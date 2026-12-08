import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Decimal from 'decimal.js';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate } from '../../common/dto/pagination.dto';
import { PurchaseStatus } from '../../common/enums';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { AuditService } from '../audit-logs/audit.service';
import {
  CreatePurchaseDto,
  ListPurchasesDto,
  PurchaseItemInputDto,
  UpdatePurchaseDto,
} from './dto/purchases.dto';

@Injectable()
export class PurchasesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async assertUnit(
    manager: EntityManager,
    productId: string,
    unitId: string,
  ): Promise<{ factor_to_base: string }> {
    const rows = await manager.query(
      `SELECT u.id, u.factor_to_base FROM product_units u
       WHERE u.id = $1 AND u.product_id = $2 AND u.is_active = true AND u.is_purchase_unit = true`,
      [unitId, productId],
    );
    if (!rows[0]) throw new BadRequestException('Purchase unit is invalid or inactive for this product');
    return rows[0];
  }

  private async insertItems(
    manager: EntityManager,
    purchaseId: string,
    items: PurchaseItemInputDto[],
  ) {
    for (const item of items) {
      const unit = await this.assertUnit(manager, item.productId, item.unitId);
      await manager.query(
        `INSERT INTO purchase_items
          (purchase_id, product_id, unit_id, quantity_ordered, factor_to_base_snapshot, cost_price, selling_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          purchaseId,
          item.productId,
          item.unitId,
          item.quantityOrdered,
          Number(unit.factor_to_base),
          item.costPrice,
          item.sellingPrice ?? null,
        ],
      );
    }
  }

  async findAll(query: ListPurchasesDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where.push(`(p.purchase_number ILIKE $${params.length} OR s.name ILIKE $${params.length})`);
    }
    if (query.status) {
      params.push(query.status);
      where.push(`p.status = $${params.length}::purchase_status`);
    }
    if (query.supplierId) {
      params.push(query.supplierId);
      where.push(`p.supplier_id = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`p.purchase_date >= $${params.length}`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`p.purchase_date <= $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `FROM purchases p JOIN suppliers s ON s.id = p.supplier_id`;
    const count = await this.dataSource.query(`SELECT count(*)::int AS count ${from} ${whereSql}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT p.id, p.purchase_number AS "purchaseNumber", p.status, p.purchase_date AS "purchaseDate",
              p.supplier_id AS "supplierId", s.name AS "supplierName", p.notes,
              p.created_at AS "createdAt", u.name AS "createdByName",
              (SELECT count(*)::int FROM purchase_items i WHERE i.purchase_id = p.id) AS "itemCount",
              (SELECT count(*)::int FROM goods_receipts r WHERE r.purchase_id = p.id) AS "receiptCount",
              (SELECT COALESCE(sum(i.quantity_ordered * i.cost_price), 0)::float8
               FROM purchase_items i WHERE i.purchase_id = p.id) AS "orderedValue"
       FROM purchases p
       JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.created_by
       ${whereSql}
       ORDER BY p.purchase_date DESC, p.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(
      `SELECT p.id, p.purchase_number AS "purchaseNumber", p.status, p.purchase_date AS "purchaseDate",
              p.supplier_id AS "supplierId", s.name AS "supplierName", p.notes,
              p.created_by AS "createdBy", u.name AS "createdByName",
              p.created_at AS "createdAt", p.updated_at AS "updatedAt"
       FROM purchases p JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.created_by
       WHERE p.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Purchase not found');
    const items = await this.dataSource.query(
      `SELECT i.id, i.product_id AS "productId", p.name AS "productName",
              i.unit_id AS "unitId", u.name AS "unitName",
              i.quantity_ordered::float8 AS "quantityOrdered",
              i.quantity_received::float8 AS "quantityReceived",
              (i.quantity_ordered - i.quantity_received)::float8 AS "quantityOutstanding",
              i.factor_to_base_snapshot::float8 AS "factorToBaseSnapshot",
              i.cost_price::float8 AS "costPrice", i.selling_price::float8 AS "sellingPrice",
              (i.quantity_ordered * i.cost_price)::float8 AS "orderedValue"
       FROM purchase_items i
       JOIN products p ON p.id = i.product_id
       JOIN product_units u ON u.id = i.unit_id
       WHERE i.purchase_id = $1 ORDER BY p.name`,
      [id],
    );
    const receipts = await this.dataSource.query(
      `SELECT r.id, r.receipt_number AS "receiptNumber", r.received_at AS "receivedAt",
              r.notes, u.name AS "receivedByName",
              (SELECT count(*)::int FROM goods_receipt_items i WHERE i.goods_receipt_id = r.id) AS "itemCount"
       FROM goods_receipts r LEFT JOIN users u ON u.id = r.received_by
       WHERE r.purchase_id = $1 ORDER BY r.received_at DESC`,
      [id],
    );
    return { ...rows[0], items, receipts };
  }

  async create(dto: CreatePurchaseDto, actor: AuthUser) {
    const id = await this.dataSource.transaction(async (manager) => {
      const supplier = await manager.query(`SELECT id FROM suppliers WHERE id = $1`, [dto.supplierId]);
      if (!supplier[0]) throw new NotFoundException('Supplier not found');
      const purchaseNumber = await nextDocumentNumber(manager, 'PO', 'purchase_number_seq');
      const rows = await manager.query(
        `INSERT INTO purchases (supplier_id, purchase_number, purchase_date, created_by, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          dto.supplierId,
          purchaseNumber,
          dto.purchaseDate ?? new Date().toISOString().slice(0, 10),
          actor.id,
          dto.notes?.trim() || null,
        ],
      );
      await this.insertItems(manager, rows[0].id, dto.items);
      await this.audit.record({
        userId: actor.id,
        action: 'purchase.created',
        tableName: 'purchases',
        recordId: rows[0].id,
        newValues: { ...dto, purchaseNumber },
        manager,
      });
      return rows[0].id;
    });
    return this.findOne(id);
  }

  async update(id: string, dto: UpdatePurchaseDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM purchases WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new NotFoundException('Purchase not found');
      const current = rows[0];
      if (current.status !== PurchaseStatus.DRAFT) {
        throw new ConflictException('Only draft purchases can be edited');
      }
      if (dto.supplierId) {
        const supplier = await manager.query(`SELECT id FROM suppliers WHERE id = $1`, [dto.supplierId]);
        if (!supplier[0]) throw new NotFoundException('Supplier not found');
      }
      const fields: string[] = [];
      const values: unknown[] = [];
      if (dto.supplierId !== undefined) {
        values.push(dto.supplierId);
        fields.push(`supplier_id = $${values.length}`);
      }
      if (dto.purchaseDate !== undefined) {
        values.push(dto.purchaseDate);
        fields.push(`purchase_date = $${values.length}`);
      }
      if (dto.notes !== undefined) {
        values.push(dto.notes?.trim() || null);
        fields.push(`notes = $${values.length}`);
      }
      if (fields.length) {
        values.push(id);
        await manager.query(
          `UPDATE purchases SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
          values,
        );
      }
      if (dto.items) {
        const oldItems = await manager.query(`SELECT * FROM purchase_items WHERE purchase_id = $1`, [id]);
        await manager.query(`DELETE FROM purchase_items WHERE purchase_id = $1`, [id]);
        await this.insertItems(manager, id, dto.items);
        dto = { ...dto, items: dto.items } as UpdatePurchaseDto;
        await this.audit.record({
          userId: actor.id,
          action: 'purchase.items_replaced',
          tableName: 'purchases',
          recordId: id,
          oldValues: { items: oldItems },
          newValues: { items: dto.items },
          manager,
        });
      }
      await this.audit.record({
        userId: actor.id,
        action: 'purchase.updated',
        tableName: 'purchases',
        recordId: id,
        oldValues: current,
        newValues: { ...dto },
        manager,
      });
    });
    return this.findOne(id);
  }

  async submit(id: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM purchases WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new NotFoundException('Purchase not found');
      if (rows[0].status !== PurchaseStatus.DRAFT) {
        throw new ConflictException('Only draft purchases can be submitted');
      }
      const count = await manager.query(
        `SELECT count(*)::int AS count FROM purchase_items WHERE purchase_id = $1`,
        [id],
      );
      if (count[0].count === 0) throw new BadRequestException('Add at least one item before submitting');
      await manager.query(
        `UPDATE purchases SET status = 'pending', updated_at = now() WHERE id = $1`,
        [id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'purchase.submitted',
        tableName: 'purchases',
        recordId: id,
        oldValues: { status: rows[0].status },
        newValues: { status: 'pending' },
        manager,
      });
    });
    return this.findOne(id);
  }

  async cancel(id: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM purchases WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new NotFoundException('Purchase not found');
      if (![PurchaseStatus.DRAFT, PurchaseStatus.PENDING].includes(rows[0].status)) {
        throw new ConflictException('Only draft or pending purchases without receipts can be cancelled');
      }
      const receipts = await manager.query(
        `SELECT 1 FROM goods_receipts WHERE purchase_id = $1 LIMIT 1`,
        [id],
      );
      if (receipts.length) {
        throw new ConflictException('A purchase with goods receipts cannot be cancelled');
      }
      await manager.query(
        `UPDATE purchases SET status = 'cancelled', updated_at = now() WHERE id = $1`,
        [id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'purchase.cancelled',
        tableName: 'purchases',
        recordId: id,
        oldValues: { status: rows[0].status },
        newValues: { status: 'cancelled' },
        manager,
      });
    });
    return this.findOne(id);
  }

  async outstandingSummary(id: string) {
    const rows = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM purchase_items
       WHERE purchase_id = $1 AND quantity_received < quantity_ordered`,
      [id],
    );
    return { outstandingItems: rows[0].count };
  }
}
