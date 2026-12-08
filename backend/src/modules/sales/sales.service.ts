import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Decimal from 'decimal.js';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate } from '../../common/dto/pagination.dto';
import { SalesStatus, StockMovementType } from '../../common/enums';
import { round2, round3, round4 } from '../../common/utils/decimal';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { AuditService } from '../audit-logs/audit.service';
import { allocateFefo, InsufficientStockError } from '../inventory/fefo';
import { InventoryService } from '../inventory/inventory.service';
import { PaymentsService } from '../payments/payments.module';
import { SettingsService } from '../settings/settings.module';
import { CreateSaleDto, ListSalesDto, SaleActionDto } from './dto/sales.dto';

interface SaleLine {
  productId: string;
  productName: string;
  unitId: string;
  unitName: string;
  quantity: number;
  factorToBase: number;
  baseQuantity: number;
  unitPrice: number;
  discountAmount: number;
  lineTotal: number;
}

@Injectable()
export class SalesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventory: InventoryService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: ListSalesDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where.push(`(s.sale_number ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
    }
    if (query.status) {
      params.push(query.status);
      where.push(`s.status = $${params.length}::sales_status`);
    }
    if (query.customerId) {
      params.push(query.customerId);
      where.push(`s.customer_id = $${params.length}`);
    }
    if (query.userId) {
      params.push(query.userId);
      where.push(`s.created_by = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`s.created_at >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`s.created_at < ($${params.length}::date + 1)`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `FROM sales s LEFT JOIN customers c ON c.id = s.customer_id`;
    const count = await this.dataSource.query(`SELECT count(*)::int AS count ${from} ${whereSql}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT s.id, s.sale_number AS "saleNumber", s.status,
              s.subtotal::float8 AS subtotal, s.discount_amount::float8 AS "discountAmount",
              s.tax_amount::float8 AS "taxAmount", s.total_amount::float8 AS "totalAmount",
              s.customer_id AS "customerId", c.name AS "customerName", c.phone AS "customerPhone",
              s.created_by AS "createdBy", u.name AS "createdByName",
              s.created_at AS "createdAt", s.voided_at AS "voidedAt",
              (SELECT count(*)::int FROM sale_items i WHERE i.sale_id = s.id) AS "itemCount",
              (SELECT COALESCE(sum(i.quantity), 0)::float8 FROM sale_items i WHERE i.sale_id = s.id) AS "unitCount",
              (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments p WHERE p.sale_id = s.id) AS "paidAmount"
       ${from}
       LEFT JOIN users u ON u.id = s.created_by
       ${whereSql}
       ORDER BY s.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(
      `SELECT s.id, s.sale_number AS "saleNumber", s.status,
              s.subtotal::float8 AS subtotal, s.discount_amount::float8 AS "discountAmount",
              s.tax_amount::float8 AS "taxAmount", s.total_amount::float8 AS "totalAmount",
              s.customer_id AS "customerId", c.name AS "customerName", c.phone AS "customerPhone",
              s.created_by AS "createdBy", u.name AS "createdByName",
              s.voided_by AS "voidedBy", vu.name AS "voidedByName", s.voided_at AS "voidedAt",
              s.created_at AS "createdAt", s.updated_at AS "updatedAt"
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN users vu ON vu.id = s.voided_by
       WHERE s.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Sale not found');
    const items = await this.dataSource.query(
      `SELECT i.id, i.product_id AS "productId", p.name AS "productName",
              i.unit_id AS "unitId", u.name AS "unitName",
              i.quantity::float8 AS quantity,
              i.factor_to_base_snapshot::float8 AS "factorToBaseSnapshot",
              i.base_quantity::float8 AS "baseQuantity",
              i.unit_price::float8 AS "unitPrice",
              i.cost_per_base_unit_snapshot::float8 AS "costPerBaseUnitSnapshot",
              i.discount_amount::float8 AS "discountAmount",
              i.line_total::float8 AS "lineTotal",
              (i.base_quantity * COALESCE(i.cost_per_base_unit_snapshot, 0))::float8 AS "lineCost",
              COALESCE((
                SELECT json_agg(json_build_object(
                  'batchId', sib.batch_id, 'batchNumber', b.batch_number,
                  'expiryDate', b.expiry_date, 'baseQuantity', sib.base_quantity::float8
                ) ORDER BY b.expiry_date NULLS LAST)
                FROM sale_item_batches sib JOIN batches b ON b.id = sib.batch_id
                WHERE sib.sale_item_id = i.id
              ), '[]'::json) AS allocations
       FROM sale_items i
       JOIN products p ON p.id = i.product_id
       JOIN product_units u ON u.id = i.unit_id
       WHERE i.sale_id = $1 ORDER BY i.created_at`,
      [id],
    );
    const payments = await this.dataSource.query(
      `SELECT id, payment_method AS "paymentMethod", amount::float8 AS amount,
              reference_number AS "referenceNumber", paid_at AS "paidAt"
       FROM payments WHERE sale_id = $1 ORDER BY paid_at`,
      [id],
    );
    const cogs = items.reduce(
      (sum, item) => sum.plus(new Decimal(item.lineCost)),
      new Decimal(0),
    );
    const grossProfit = new Decimal(rows[0].subtotal)
      .minus(rows[0].discountAmount)
      .minus(cogs)
      .toDecimalPlaces(2)
      .toNumber();
    const paidAmount = payments.reduce(
      (sum, payment) => sum.plus(payment.amount),
      new Decimal(0),
    ).toDecimalPlaces(2).toNumber();
    return {
      ...rows[0],
      items,
      payments,
      totals: { cogs: cogs.toDecimalPlaces(2).toNumber(), grossProfit, paidAmount },
    };
  }

  async create(dto: CreateSaleDto, actor: AuthUser) {
    const allowUnknownExpiry = await this.settings.get<boolean>('allow_sale_unknown_expiry', false);

    const id = await this.dataSource.transaction(async (manager) => {
      if (dto.customerId) {
        const customer = await manager.query(`SELECT id FROM customers WHERE id = $1`, [dto.customerId]);
        if (!customer[0]) throw new NotFoundException('Customer not found');
      }

      const lines: SaleLine[] = [];
      for (const item of dto.items) {
        const rows = await manager.query(
          `SELECT u.id, u.name, u.factor_to_base, u.selling_price, p.name AS product_name
           FROM product_units u JOIN products p ON p.id = u.product_id
           WHERE u.id = $1 AND u.product_id = $2 AND u.is_active = true AND u.is_sale_unit = true
             AND p.is_active = true`,
          [item.unitId, item.productId],
        );
        if (!rows[0]) {
          throw new BadRequestException('Selected product or selling unit is not available');
        }
        const unit = rows[0];
        const gross = new Decimal(item.quantity).mul(unit.selling_price);
        const discount = new Decimal(item.discountAmount ?? 0);
        if (discount.gt(gross)) {
          throw new BadRequestException(`Line discount exceeds the line amount for ${unit.product_name}`);
        }
        const baseQuantity = round3(
          new Decimal(item.quantity).mul(unit.factor_to_base).toNumber(),
        );
        lines.push({
          productId: item.productId,
          productName: unit.product_name,
          unitId: item.unitId,
          unitName: unit.name,
          quantity: item.quantity,
          factorToBase: Number(unit.factor_to_base),
          baseQuantity,
          unitPrice: Number(unit.selling_price),
          discountAmount: round2(discount.toNumber()),
          lineTotal: round2(gross.minus(discount).toNumber()),
        });
      }

      const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
      const discountAmount = round2(dto.discountAmount ?? 0);
      if (discountAmount > subtotal) {
        throw new BadRequestException('Overall discount cannot exceed the subtotal');
      }
      const taxAmount = round2(dto.taxAmount ?? 0);
      const totalAmount = round2(subtotal - discountAmount + taxAmount);
      if (totalAmount < 0) throw new BadRequestException('Sale total cannot be negative');

      const payments = dto.payments ?? [];
      if (totalAmount > 0) {
        this.payments.validate(payments, totalAmount);
      } else if (payments.length > 0) {
        throw new BadRequestException('A zero-total sale cannot have payments');
      }

      const saleNumber = await nextDocumentNumber(manager, 'SALE', 'sale_number_seq');
      const saleRows = await manager.query(
        `INSERT INTO sales
          (customer_id, sale_number, subtotal, discount_amount, tax_amount, total_amount, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          dto.customerId ?? null,
          saleNumber,
          subtotal,
          discountAmount,
          taxAmount,
          totalAmount,
          actor.id,
        ],
      );
      const saleId = saleRows[0].id as string;

      const orderedLines = [...lines].sort((a, b) => a.productId.localeCompare(b.productId));
      for (const line of orderedLines) {
        const batches = await manager.query(
          `SELECT id, batch_number, expiry_date, quantity, cost_per_base_unit, created_at
           FROM batches WHERE product_id = $1 AND quantity > 0
           ORDER BY expiry_date ASC NULLS LAST, created_at ASC
           FOR UPDATE`,
          [line.productId],
        );
        let allocations;
        try {
          allocations = allocateFefo(
            batches.map((b) => ({
              id: b.id,
              quantity: Number(b.quantity),
              expiryDate: b.expiry_date,
              createdAt: b.created_at,
              batchNumber: b.batch_number,
            })),
            line.baseQuantity,
            { allowUnknownExpiry },
          );
        } catch (error) {
          if (error instanceof InsufficientStockError) {
            throw new ConflictException(
              `${line.productName}: insufficient eligible stock. Required ${error.required}, available ${error.available}. Expired or unknown-expiry batches are not sold automatically.`,
            );
          }
          throw error;
        }

        const batchById = new Map<string, { cost_per_base_unit: string | number | null }>(
          batches.map((b) => [b.id as string, b as { cost_per_base_unit: string | number | null }]),
        );
        let costTotal = new Decimal(0);
        for (const allocation of allocations) {
          const batch = batchById.get(allocation.batchId);
          costTotal = costTotal.plus(
            new Decimal(allocation.quantity).mul(batch?.cost_per_base_unit ?? 0),
          );
        }
        const costPerBase = round4(costTotal.div(line.baseQuantity).toNumber());

        const itemRows = await manager.query(
          `INSERT INTO sale_items
            (sale_id, product_id, unit_id, quantity, factor_to_base_snapshot, base_quantity,
             unit_price, cost_per_base_unit_snapshot, discount_amount, line_total)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [
            saleId,
            line.productId,
            line.unitId,
            line.quantity,
            line.factorToBase,
            line.baseQuantity,
            line.unitPrice,
            costPerBase,
            line.discountAmount,
            line.lineTotal,
          ],
        );
        const saleItemId = itemRows[0].id as string;

        for (const allocation of allocations) {
          await manager.query(
            `INSERT INTO sale_item_batches (sale_item_id, batch_id, base_quantity)
             VALUES ($1, $2, $3)`,
            [saleItemId, allocation.batchId, allocation.quantity],
          );
          await this.inventory.changeBatchQuantity(manager, allocation.batchId, -allocation.quantity);
          await this.inventory.recordMovement(manager, {
            productId: line.productId,
            batchId: allocation.batchId,
            movementType: StockMovementType.SALE,
            quantityChange: -allocation.quantity,
            referenceType: 'sale',
            referenceId: saleId,
            createdBy: actor.id,
            notes: `Sale ${saleNumber}`,
          });
        }
      }

      if (payments.length > 0) {
        await this.payments.insert(manager, saleId, payments, new Date());
      }
      await this.audit.record({
        userId: actor.id,
        action: 'sale.created',
        tableName: 'sales',
        recordId: saleId,
        newValues: {
          saleNumber,
          subtotal,
          discountAmount,
          taxAmount,
          totalAmount,
          customerId: dto.customerId ?? null,
          items: orderedLines,
          payments: payments.map((p) => ({ paymentMethod: p.paymentMethod, amount: p.amount })),
        },
        manager,
      });
      return saleId;
    });
    return this.findOne(id);
  }

  async voidSale(id: string, dto: SaleActionDto, actor: AuthUser) {
    await this.reverseSale(id, 'void', dto.reason, actor);
    return this.findOne(id);
  }

  async refundSale(id: string, dto: SaleActionDto, actor: AuthUser) {
    await this.reverseSale(id, 'refund', dto.reason, actor);
    return this.findOne(id);
  }

  private async reverseSale(
    id: string,
    mode: 'void' | 'refund',
    reason: string | undefined,
    actor: AuthUser,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const sales = await manager.query(`SELECT * FROM sales WHERE id = $1 FOR UPDATE`, [id]);
      if (!sales[0]) throw new NotFoundException('Sale not found');
      const sale = sales[0];
      if (sale.status !== SalesStatus.COMPLETED) {
        throw new ConflictException('Only completed sales can be voided or refunded');
      }
      const allocations = await manager.query(
        `SELECT sib.batch_id, sib.base_quantity, si.product_id, b.batch_number
         FROM sale_item_batches sib
         JOIN sale_items si ON si.id = sib.sale_item_id
         JOIN batches b ON b.id = sib.batch_id
         WHERE si.sale_id = $1
         ORDER BY si.product_id, sib.batch_id`,
        [id],
      );
      for (const allocation of allocations) {
        await this.inventory.changeBatchQuantity(manager, allocation.batch_id, Number(allocation.base_quantity));
        await this.inventory.recordMovement(manager, {
          productId: allocation.product_id,
          batchId: allocation.batch_id,
          movementType: StockMovementType.SALE_RETURN,
          quantityChange: Number(allocation.base_quantity),
          referenceType: mode === 'void' ? 'sale_void' : 'sale_refund',
          referenceId: id,
          createdBy: actor.id,
          notes: `${mode === 'void' ? 'Void' : 'Refund'} of ${sale.sale_number}${reason ? `: ${reason}` : ''}`,
        });
      }
      const status = mode === 'void' ? SalesStatus.VOIDED : SalesStatus.REFUNDED;
      await manager.query(
        `UPDATE sales SET status = $1, voided_by = $2, voided_at = now(), updated_at = now() WHERE id = $3`,
        [status, actor.id, id],
      );
      await this.audit.record({
        userId: actor.id,
        action: mode === 'void' ? 'sale.voided' : 'sale.refunded',
        tableName: 'sales',
        recordId: id,
        oldValues: { status: sale.status, totalAmount: sale.total_amount },
        newValues: { status, reason: reason ?? null, restockedAllocations: allocations.length },
        manager,
      });
    });
  }
}
