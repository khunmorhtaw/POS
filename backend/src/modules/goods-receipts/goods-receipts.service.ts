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
import { PurchaseStatus, StockMovementType } from '../../common/enums';
import { round3, round4 } from '../../common/utils/decimal';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { ListReceiptsDto, ReceivePurchaseDto } from '../purchases/dto/purchases.dto';

@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: ListReceiptsDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where.push(
        `(r.receipt_number ILIKE $${params.length} OR p.purchase_number ILIKE $${params.length}
          OR s.name ILIKE $${params.length})`,
      );
    }
    if (query.purchaseId) {
      params.push(query.purchaseId);
      where.push(`r.purchase_id = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `
      FROM goods_receipts r
      JOIN purchases p ON p.id = r.purchase_id
      JOIN suppliers s ON s.id = p.supplier_id
    `;
    const count = await this.dataSource.query(`SELECT count(*)::int AS count ${from} ${whereSql}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT r.id, r.receipt_number AS "receiptNumber", r.purchase_id AS "purchaseId",
              p.purchase_number AS "purchaseNumber", s.name AS "supplierName",
              r.received_at AS "receivedAt", r.notes, u.name AS "receivedByName",
              (SELECT count(*)::int FROM goods_receipt_items i WHERE i.goods_receipt_id = r.id) AS "itemCount",
              (SELECT COALESCE(sum(i.base_quantity * i.cost_per_base_unit), 0)::float8
               FROM goods_receipt_items i WHERE i.goods_receipt_id = r.id) AS "receivedValue"
       ${from}
       LEFT JOIN users u ON u.id = r.received_by
       ${whereSql}
       ORDER BY r.received_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(
      `SELECT r.id, r.receipt_number AS "receiptNumber", r.purchase_id AS "purchaseId",
              p.purchase_number AS "purchaseNumber", s.name AS "supplierName",
              r.received_at AS "receivedAt", r.received_by AS "receivedBy",
              u.name AS "receivedByName", r.notes, r.created_at AS "createdAt"
       FROM goods_receipts r
       JOIN purchases p ON p.id = r.purchase_id
       JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = r.received_by
       WHERE r.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Goods receipt not found');
    const items = await this.dataSource.query(
      `SELECT i.id, i.purchase_item_id AS "purchaseItemId", i.batch_id AS "batchId",
              b.batch_number AS "batchNumber", b.expiry_date AS "expiryDate",
              p.name AS "productName", p.id AS "productId", u.name AS "unitName",
              i.quantity_received::float8 AS "quantityReceived",
              i.factor_to_base_snapshot::float8 AS "factorToBaseSnapshot",
              i.base_quantity::float8 AS "baseQuantity",
              i.cost_per_base_unit::float8 AS "costPerBaseUnit",
              (i.base_quantity * i.cost_per_base_unit)::float8 AS "lineValue"
       FROM goods_receipt_items i
       JOIN purchase_items pi ON pi.id = i.purchase_item_id
       JOIN products p ON p.id = pi.product_id
       JOIN product_units u ON u.id = pi.unit_id
       JOIN batches b ON b.id = i.batch_id
       WHERE i.goods_receipt_id = $1 ORDER BY p.name`,
      [id],
    );
    const totalValue = items.reduce(
      (sum, item) => sum.plus(item.lineValue),
      new Decimal(0),
    ).toDecimalPlaces(2).toNumber();
    return { ...rows[0], items, totalValue };
  }

  async receive(purchaseId: string, dto: ReceivePurchaseDto, actor: AuthUser) {
    const receiptId = await this.dataSource.transaction(async (manager) => {
      const purchaseRows = await manager.query(
        `SELECT * FROM purchases WHERE id = $1 FOR UPDATE`,
        [purchaseId],
      );
      if (!purchaseRows[0]) throw new NotFoundException('Purchase not found');
      const purchase = purchaseRows[0];
      if (![PurchaseStatus.PENDING, PurchaseStatus.PARTIALLY_RECEIVED].includes(purchase.status)) {
        throw new ConflictException(
          'Goods can only be received against a pending or partially received purchase',
        );
      }

      const receiptNumber = await nextDocumentNumber(manager, 'GRN', 'receipt_number_seq');
      const receiptRows = await manager.query(
        `INSERT INTO goods_receipts (purchase_id, receipt_number, received_at, received_by, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          purchaseId,
          receiptNumber,
          dto.receivedAt ? new Date(dto.receivedAt) : new Date(),
          actor.id,
          dto.notes?.trim() || null,
        ],
      );
      const receiptId = receiptRows[0].id;

      for (const line of dto.items) {
        const itemRows = await manager.query(
          `SELECT pi.*, p.name AS product_name
           FROM purchase_items pi JOIN products p ON p.id = pi.product_id
           WHERE pi.id = $1 AND pi.purchase_id = $2 FOR UPDATE`,
          [line.purchaseItemId, purchaseId],
        );
        if (!itemRows[0]) throw new NotFoundException('Purchase item not found on this purchase');
        const purchaseItem = itemRows[0];
        const outstanding = new Decimal(purchaseItem.quantity_ordered)
          .minus(purchaseItem.quantity_received);
        if (new Decimal(line.quantityReceived).gt(outstanding)) {
          throw new ConflictException(
            `Cannot receive more than the outstanding quantity for ${purchaseItem.product_name} (outstanding ${outstanding.toFixed(3)})`,
          );
        }
        const baseQuantity = round3(
          new Decimal(line.quantityReceived).mul(purchaseItem.factor_to_base_snapshot).toNumber(),
        );
        if (baseQuantity <= 0) throw new BadRequestException('Received base quantity must be positive');
        const costPerBaseUnit =
          line.costPerBaseUnit !== undefined
            ? round4(line.costPerBaseUnit)
            : round4(
                new Decimal(purchaseItem.cost_price)
                  .div(purchaseItem.factor_to_base_snapshot)
                  .toNumber(),
              );

        let batch;
        if (line.batchId) {
          batch = await this.inventory.lockBatch(manager, line.batchId);
          if (batch.product_id !== purchaseItem.product_id) {
            throw new BadRequestException('Batch does not belong to the purchased product');
          }
        } else {
          batch = await this.inventory.findOrCreateBatch(manager, {
            productId: purchaseItem.product_id,
            batchNumber: line.batchNumber,
            expiryDate: line.expiryDate,
            costPerBaseUnit,
          });
        }

        const oldQuantity = new Decimal(batch.quantity);
        const oldCost = new Decimal(
          batch.cost_per_base_unit !== null ? batch.cost_per_base_unit : costPerBaseUnit,
        );
        const newQuantity = oldQuantity.plus(baseQuantity);
        const weightedCost = newQuantity.gt(0)
          ? oldQuantity.mul(oldCost).plus(new Decimal(baseQuantity).mul(costPerBaseUnit)).div(newQuantity)
          : new Decimal(costPerBaseUnit);

        await this.inventory.changeBatchQuantity(manager, batch.id, baseQuantity);
        await manager.query(
          `UPDATE batches SET cost_per_base_unit = $1, updated_at = now() WHERE id = $2`,
          [round4(weightedCost.toNumber()), batch.id],
        );

        await manager.query(
          `INSERT INTO goods_receipt_items
            (goods_receipt_id, purchase_item_id, batch_id, quantity_received,
             factor_to_base_snapshot, base_quantity, cost_per_base_unit)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            receiptId,
            purchaseItem.id,
            batch.id,
            line.quantityReceived,
            purchaseItem.factor_to_base_snapshot,
            baseQuantity,
            costPerBaseUnit,
          ],
        );
        await manager.query(
          `UPDATE purchase_items SET quantity_received = quantity_received + $1, updated_at = now()
           WHERE id = $2`,
          [line.quantityReceived, purchaseItem.id],
        );
        await this.inventory.recordMovement(manager, {
          productId: purchaseItem.product_id,
          batchId: batch.id,
          movementType: StockMovementType.PURCHASE_RECEIPT,
          quantityChange: baseQuantity,
          referenceType: 'goods_receipt',
          referenceId: receiptId,
          createdBy: actor.id,
          notes: `Goods receipt ${receiptNumber}`,
        });

        if (purchaseItem.selling_price !== null) {
          const before = await manager.query(
            `SELECT selling_price FROM product_units WHERE id = $1`,
            [purchaseItem.unit_id],
          );
          await manager.query(
            `UPDATE product_units SET selling_price = $1, updated_at = now() WHERE id = $2`,
            [purchaseItem.selling_price, purchaseItem.unit_id],
          );
          await this.audit.record({
            userId: actor.id,
            action: 'product_unit.retail_price_updated',
            tableName: 'product_units',
            recordId: purchaseItem.unit_id,
            oldValues: before[0],
            newValues: { sellingPrice: purchaseItem.selling_price, source: 'goods_receipt' },
            manager,
          });
        }
      }

      const progress = await manager.query(
        `SELECT count(*) FILTER (WHERE quantity_received < quantity_ordered)::int AS outstanding,
                count(*) FILTER (WHERE quantity_received > 0)::int AS received
         FROM purchase_items WHERE purchase_id = $1`,
        [purchaseId],
      );
      const nextStatus =
        progress[0].outstanding === 0
          ? PurchaseStatus.RECEIVED
          : progress[0].received > 0
            ? PurchaseStatus.PARTIALLY_RECEIVED
            : purchase.status;
      await manager.query(
        `UPDATE purchases SET status = $1, updated_at = now() WHERE id = $2`,
        [nextStatus, purchaseId],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'goods_receipt.created',
        tableName: 'goods_receipts',
        recordId: receiptId,
        newValues: {
          receiptNumber,
          purchaseId,
          status: nextStatus,
          items: dto.items.length,
        },
        manager,
      });
      return receiptId;
    });
    return this.findOne(receiptId);
  }
}
