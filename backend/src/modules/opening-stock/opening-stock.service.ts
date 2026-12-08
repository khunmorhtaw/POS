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
import { OpeningStockStatus, StockMovementType } from '../../common/enums';
import { round3 } from '../../common/utils/decimal';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  AddOpeningStockItemDto,
  BulkOpeningItemsDto,
  CreateOpeningStockDto,
  ListOpeningStockDto,
  OpeningImportRowDto,
  ReverseOpeningStockDto,
  UpdateOpeningStockDto,
  UpdateOpeningStockItemDto,
} from './dto/opening-stock.dto';

export interface ResolvedImportRow {
  rowNumber: number;
  productId: string;
  productName: string;
  unitId: string;
  unitName: string;
  factorToBase: number;
  batchId: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number;
  baseQuantity: number;
  costPerBaseUnit: number | null;
  valid: boolean;
  error?: string;
  isNewBatch?: boolean;
}

@Injectable()
export class OpeningStockService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  private normalizeOptional(value?: string | null) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private async getSessionRow(manager: EntityManager, id: string, lock = false) {
    const rows = await manager.query(
      `SELECT * FROM opening_stock_sessions WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Opening stock session not found');
    return rows[0];
  }

  private async getDetail(id: string) {
    const sessions = await this.dataSource.query(
      `SELECT s.id, s.reference_number AS "referenceNumber", s.status, s.stock_date AS "stockDate",
              s.notes, s.created_by AS "createdBy", uc.name AS "createdByName",
              s.posted_by AS "postedBy", up.name AS "postedByName", s.posted_at AS "postedAt",
              s.reversed_by AS "reversedBy", ur.name AS "reversedByName", s.reversed_at AS "reversedAt",
              s.reversal_reason AS "reversalReason",
              s.created_at AS "createdAt", s.updated_at AS "updatedAt"
       FROM opening_stock_sessions s
       LEFT JOIN users uc ON uc.id = s.created_by
       LEFT JOIN users up ON up.id = s.posted_by
       LEFT JOIN users ur ON ur.id = s.reversed_by
       WHERE s.id = $1`,
      [id],
    );
    if (!sessions[0]) throw new NotFoundException('Opening stock session not found');
    const items = await this.dataSource.query(
      `SELECT oi.id, oi.product_id AS "productId", p.name AS "productName",
              oi.batch_id AS "batchId", b.batch_number AS "batchNumber", b.expiry_date AS "expiryDate",
              b.quantity::float8 AS "batchQuantity",
              oi.unit_id AS "unitId", u.name AS "unitName",
              oi.quantity::float8 AS quantity,
              oi.factor_to_base_snapshot::float8 AS "factorToBaseSnapshot",
              oi.base_quantity::float8 AS "baseQuantity",
              oi.cost_per_base_unit::float8 AS "costPerBaseUnit",
              (oi.base_quantity * COALESCE(oi.cost_per_base_unit, 0))::float8 AS "costValue"
       FROM opening_stock_items oi
       JOIN products p ON p.id = oi.product_id
       JOIN batches b ON b.id = oi.batch_id
       JOIN product_units u ON u.id = oi.unit_id
       WHERE oi.opening_stock_session_id = $1
       ORDER BY p.name, b.expiry_date ASC NULLS LAST`,
      [id],
    );
    const movements = await this.dataSource.query(
      `SELECT sm.id, sm.product_id AS "productId", p.name AS "productName",
              sm.batch_id AS "batchId", b.batch_number AS "batchNumber",
              sm.movement_type AS "movementType", sm.quantity_change::float8 AS "quantityChange",
              sm.reference_type AS "referenceType", sm.created_at AS "createdAt", sm.notes
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       JOIN batches b ON b.id = sm.batch_id
       WHERE sm.reference_id = $1 AND sm.reference_type IN ('opening_stock','opening_stock_reversal')
       ORDER BY sm.created_at`,
      [id],
    );
    const totals = items.reduce(
      (acc, item) => {
        acc.baseQuantity = round3(new Decimal(acc.baseQuantity).plus(item.baseQuantity).toNumber());
        acc.costValue = new Decimal(acc.costValue).plus(item.costValue).toDecimalPlaces(2).toNumber();
        return acc;
      },
      { baseQuantity: 0, costValue: 0 },
    );
    return { ...sessions[0], items, movements, totals };
  }

  async findAll(query: ListOpeningStockDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where.push(`s.reference_number ILIKE $${params.length}`);
    }
    if (query.status) {
      params.push(query.status);
      where.push(`s.status = $${params.length}::opening_stock_status`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`s.stock_date >= $${params.length}`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`s.stock_date <= $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM opening_stock_sessions s ${whereSql}`,
      params,
    );
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT s.id, s.reference_number AS "referenceNumber", s.status, s.stock_date AS "stockDate",
              s.notes, s.created_at AS "createdAt", s.posted_at AS "postedAt",
              u.name AS "createdByName",
              (SELECT count(*)::int FROM opening_stock_items i WHERE i.opening_stock_session_id = s.id) AS "itemCount",
              (SELECT COALESCE(sum(i.base_quantity), 0)::float8 FROM opening_stock_items i
               WHERE i.opening_stock_session_id = s.id) AS "totalBaseQuantity"
       FROM opening_stock_sessions s
       LEFT JOIN users u ON u.id = s.created_by
       ${whereSql}
       ORDER BY s.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  findOne(id: string) {
    return this.getDetail(id);
  }

  async create(dto: CreateOpeningStockDto, actor: AuthUser) {
    const id = await this.dataSource.transaction(async (manager) => {
      const reference =
        dto.referenceNumber?.trim() ||
        (await nextDocumentNumber(manager, 'OS', 'opening_stock_number_seq'));
      const stockDate = dto.stockDate ?? new Date().toISOString().slice(0, 10);
      const rows = await manager.query(
        `INSERT INTO opening_stock_sessions (reference_number, stock_date, notes, created_by)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [reference, stockDate, dto.notes?.trim() || null, actor.id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.created',
        tableName: 'opening_stock_sessions',
        recordId: rows[0].id,
        newValues: { reference, stockDate, notes: dto.notes ?? null },
        manager,
      });
      return rows[0].id;
    });
    return this.getDetail(id);
  }

  async update(id: string, dto: UpdateOpeningStockDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Only draft opening stock can be edited');
      }
      const fields: string[] = [];
      const values: unknown[] = [];
      if (dto.stockDate !== undefined) {
        values.push(dto.stockDate);
        fields.push(`stock_date = $${values.length}`);
      }
      if (dto.notes !== undefined) {
        values.push(dto.notes?.trim() || null);
        fields.push(`notes = $${values.length}`);
      }
      if (fields.length === 0) return;
      values.push(id);
      await manager.query(
        `UPDATE opening_stock_sessions SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
        values,
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.updated',
        tableName: 'opening_stock_sessions',
        recordId: id,
        oldValues: session,
        newValues: { ...dto } as Record<string, unknown>,
        manager,
      });
    });
    return this.getDetail(id);
  }

  private async resolveUnit(manager: EntityManager, productId: string, unitId: string) {
    const rows = await manager.query(
      `SELECT * FROM product_units WHERE id = $1 AND product_id = $2 AND is_active = true`,
      [unitId, productId],
    );
    if (!rows[0]) throw new BadRequestException('Selected unit is not active for this product');
    return rows[0];
  }

  private async insertItem(
    manager: EntityManager,
    session: { id: string },
    data: {
      productId: string;
      unitId: string;
      batchId: string;
      quantity: number;
      factorToBase: number;
      baseQuantity: number;
      costPerBaseUnit: number | null;
    },
  ) {
    const duplicate = await manager.query(
      `SELECT 1 FROM opening_stock_items WHERE opening_stock_session_id = $1 AND batch_id = $2`,
      [session.id, data.batchId],
    );
    if (duplicate.length) {
      throw new ConflictException('This batch is already included in the session');
    }
    await manager.query(
      `INSERT INTO opening_stock_items
        (opening_stock_session_id, product_id, batch_id, unit_id, quantity,
         factor_to_base_snapshot, base_quantity, cost_per_base_unit)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        session.id,
        data.productId,
        data.batchId,
        data.unitId,
        data.quantity,
        data.factorToBase,
        data.baseQuantity,
        data.costPerBaseUnit,
      ],
    );
  }

  async addItem(id: string, dto: AddOpeningStockItemDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Items can only be added to a draft session');
      }
      const product = await manager.query(`SELECT id FROM products WHERE id = $1`, [dto.productId]);
      if (!product[0]) throw new NotFoundException('Product not found');
      const unit = await this.resolveUnit(manager, dto.productId, dto.unitId);

      let batchId = dto.batchId;
      if (batchId) {
        const batch = await manager.query(
          `SELECT id, product_id FROM batches WHERE id = $1`,
          [batchId],
        );
        if (!batch[0]) throw new NotFoundException('Batch not found');
        if (batch[0].product_id !== dto.productId) {
          throw new BadRequestException('Batch does not belong to the selected product');
        }
      } else {
        const batch = await this.inventory.findOrCreateBatch(manager, {
          productId: dto.productId,
          batchNumber: dto.batchNumber,
          expiryDate: dto.expiryDate,
          costPerBaseUnit: dto.costPerBaseUnit,
        });
        batchId = batch.id;
      }

      if (!batchId) throw new BadRequestException('A batch is required');
      const baseQuantity = round3(new Decimal(dto.quantity).mul(unit.factor_to_base).toNumber());
      await this.insertItem(manager, session, {
        productId: dto.productId,
        unitId: dto.unitId,
        batchId,
        quantity: dto.quantity,
        factorToBase: Number(unit.factor_to_base),
        baseQuantity,
        costPerBaseUnit: dto.costPerBaseUnit ?? null,
      });
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.item_added',
        tableName: 'opening_stock_sessions',
        recordId: id,
        newValues: { ...dto, batchId, baseQuantity },
        manager,
      });
    });
    return this.getDetail(id);
  }

  async updateItem(id: string, itemId: string, dto: UpdateOpeningStockItemDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Items can only be edited in a draft session');
      }
      const rows = await manager.query(
        `SELECT * FROM opening_stock_items WHERE id = $1 AND opening_stock_session_id = $2`,
        [itemId, id],
      );
      if (!rows[0]) throw new NotFoundException('Opening stock item not found');
      const current = rows[0];
      const unitId = dto.unitId ?? current.unit_id;
      const unit = await this.resolveUnit(manager, current.product_id, unitId);
      const quantity = dto.quantity ?? Number(current.quantity);
      const baseQuantity = round3(new Decimal(quantity).mul(unit.factor_to_base).toNumber());
      const cost =
        dto.costPerBaseUnit !== undefined ? dto.costPerBaseUnit : current.cost_per_base_unit;
      await manager.query(
        `UPDATE opening_stock_items
         SET unit_id = $1, quantity = $2, factor_to_base_snapshot = $3, base_quantity = $4,
             cost_per_base_unit = $5
         WHERE id = $6`,
        [unitId, quantity, Number(unit.factor_to_base), baseQuantity, cost, itemId],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.item_updated',
        tableName: 'opening_stock_items',
        recordId: itemId,
        oldValues: current,
        newValues: { unitId, quantity, baseQuantity, cost },
        manager,
      });
    });
    return this.getDetail(id);
  }

  async removeItem(id: string, itemId: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Items can only be removed from a draft session');
      }
      const rows = await manager.query(
        `DELETE FROM opening_stock_items WHERE id = $1 AND opening_stock_session_id = $2 RETURNING *`,
        [itemId, id],
      );
      if (!rows[0]) throw new NotFoundException('Opening stock item not found');
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.item_removed',
        tableName: 'opening_stock_items',
        recordId: itemId,
        oldValues: rows[0],
        manager,
      });
    });
    return this.getDetail(id);
  }

  async post(id: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Only a draft opening stock session can be posted');
      }
      const items = await manager.query(
        `SELECT oi.*, b.product_id AS batch_product_id FROM opening_stock_items oi
         JOIN batches b ON b.id = oi.batch_id
         WHERE oi.opening_stock_session_id = $1`,
        [id],
      );
      if (items.length === 0) {
        throw new BadRequestException('Add at least one item before posting');
      }
      for (const item of items) {
        if (item.batch_product_id !== item.product_id) {
          throw new ConflictException('Opening stock item batch/product mismatch');
        }
        await this.inventory.changeBatchQuantity(manager, item.batch_id, Number(item.base_quantity));
        if (item.cost_per_base_unit !== null) {
          await manager.query(
            `UPDATE batches SET cost_per_base_unit = $1, updated_at = now() WHERE id = $2`,
            [item.cost_per_base_unit, item.batch_id],
          );
        }
        await this.inventory.recordMovement(manager, {
          productId: item.product_id,
          batchId: item.batch_id,
          movementType: StockMovementType.OPENING_STOCK,
          quantityChange: Number(item.base_quantity),
          referenceType: 'opening_stock',
          referenceId: id,
          createdBy: actor.id,
          notes: `Opening stock ${session.reference_number}`,
        });
      }
      await manager.query(
        `UPDATE opening_stock_sessions
         SET status = 'posted', posted_by = $1, posted_at = now(), updated_at = now()
         WHERE id = $2`,
        [actor.id, id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.posted',
        tableName: 'opening_stock_sessions',
        recordId: id,
        oldValues: { status: session.status },
        newValues: { status: 'posted', items: items.length },
        manager,
      });
    });
    return this.getDetail(id);
  }

  async reverse(id: string, dto: ReverseOpeningStockDto, actor: AuthUser) {
    if (!dto.reason?.trim()) throw new BadRequestException('A reversal reason is required');
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.POSTED) {
        throw new ConflictException('Only a posted opening stock session can be reversed');
      }
      const items = await manager.query(
        `SELECT * FROM opening_stock_items WHERE opening_stock_session_id = $1`,
        [id],
      );
      for (const item of items) {
        await this.inventory.changeBatchQuantity(manager, item.batch_id, -Number(item.base_quantity));
        await this.inventory.recordMovement(manager, {
          productId: item.product_id,
          batchId: item.batch_id,
          movementType: StockMovementType.ADJUSTMENT_OUT,
          quantityChange: -Number(item.base_quantity),
          referenceType: 'opening_stock_reversal',
          referenceId: id,
          createdBy: actor.id,
          notes: `Reversal of ${session.reference_number}: ${dto.reason.trim()}`,
        });
      }
      await manager.query(
        `UPDATE opening_stock_sessions
         SET status = 'reversed', reversed_by = $1, reversed_at = now(),
             reversal_reason = $2, updated_at = now()
         WHERE id = $3`,
        [actor.id, dto.reason.trim(), id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.reversed',
        tableName: 'opening_stock_sessions',
        recordId: id,
        oldValues: { status: session.status },
        newValues: { status: 'reversed', reason: dto.reason.trim() },
        manager,
      });
    });
    return this.getDetail(id);
  }

  async cancel(id: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Only a draft session can be cancelled');
      }
      await manager.query(
        `UPDATE opening_stock_sessions SET status = 'cancelled', updated_at = now() WHERE id = $1`,
        [id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.cancelled',
        tableName: 'opening_stock_sessions',
        recordId: id,
        oldValues: { status: session.status },
        newValues: { status: 'cancelled' },
        manager,
      });
    });
    return this.getDetail(id);
  }

  async remove(id: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Only a draft session can be deleted; posted sessions must be reversed');
      }
      await manager.query(`DELETE FROM opening_stock_sessions WHERE id = $1`, [id]);
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.deleted',
        tableName: 'opening_stock_sessions',
        recordId: id,
        oldValues: session,
        manager,
      });
    });
    return { success: true };
  }

  private normalizeDate(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    const text = String(value).trim();
    return text ? text.slice(0, 10) : null;
  }

  private async resolveImportRow(
    manager: EntityManager,
    sessionId: string,
    row: OpeningImportRowDto,
    rowNumber: number,
    seenKeys: Set<string>,
    createBatches: boolean,
  ): Promise<ResolvedImportRow> {
    const base: ResolvedImportRow = {
      rowNumber,
      productId: '',
      productName: '',
      unitId: '',
      unitName: '',
      factorToBase: 0,
      batchId: null as string | null,
      batchNumber: this.normalizeOptional(row.batchNumber),
      expiryDate: this.normalizeDate(row.expiryDate),
      quantity: Number(row.quantity),
      baseQuantity: 0,
      costPerBaseUnit: row.costPerBaseUnit ?? null,
      valid: false,
    };
    try {
      let product: { id: string; name: string } | undefined;
      if (row.productId) {
        const rows = await manager.query(`SELECT id, name FROM products WHERE id = $1`, [row.productId]);
        product = rows[0];
      } else if (row.productBarcode) {
        const rows = await manager.query(
          `SELECT p.id, p.name FROM product_units u JOIN products p ON p.id = u.product_id
           WHERE u.barcode = $1`,
          [row.productBarcode.trim()],
        );
        product = rows[0];
      } else if (row.productName) {
        const rows = await manager.query(
          `SELECT id, name FROM products WHERE lower(name) = lower($1) LIMIT 1`,
          [row.productName.trim()],
        );
        product = rows[0];
      }
      if (!product) throw new Error('Product not found');
      base.productId = product.id;
      base.productName = product.name;

      let unit;
      if (row.unitId) {
        const rows = await manager.query(
          `SELECT * FROM product_units WHERE id = $1 AND product_id = $2 AND is_active = true`,
          [row.unitId, product.id],
        );
        unit = rows[0];
      } else if (row.unitName) {
        const rows = await manager.query(
          `SELECT * FROM product_units WHERE product_id = $1 AND lower(name) = lower($2) AND is_active = true`,
          [product.id, row.unitName.trim()],
        );
        unit = rows[0];
      } else {
        const rows = await manager.query(
          `SELECT * FROM product_units WHERE product_id = $1 AND is_base_unit AND is_active = true`,
          [product.id],
        );
        unit = rows[0];
      }
      if (!unit) throw new Error('Unit not found for this product');
      base.unitId = unit.id;
      base.unitName = unit.name;
      base.factorToBase = Number(unit.factor_to_base);
      base.baseQuantity = round3(new Decimal(base.quantity).mul(unit.factor_to_base).toNumber());
      if (!new Decimal(base.quantity).gt(0)) throw new Error('Quantity must be positive');

      const key = `${product.id}|${base.batchNumber ?? ''}|${base.expiryDate ?? ''}`;
      if (seenKeys.has(key)) throw new Error('Duplicate product/batch in this import');
      seenKeys.add(key);

      const existing = await manager.query(
        `SELECT id FROM batches
         WHERE product_id = $1 AND batch_number IS NOT DISTINCT FROM $2 AND expiry_date IS NOT DISTINCT FROM $3`,
        [product.id, base.batchNumber, base.expiryDate],
      );
      if (existing[0]) {
        const duplicate = await manager.query(
          `SELECT 1 FROM opening_stock_items WHERE opening_stock_session_id = $1 AND batch_id = $2`,
          [sessionId, existing[0].id],
        );
        if (duplicate.length) throw new Error('This batch is already included in the session');
        base.batchId = existing[0].id;
      } else if (createBatches) {
        const batch = await this.inventory.findOrCreateBatch(manager, {
          productId: product.id,
          batchNumber: base.batchNumber,
          expiryDate: base.expiryDate,
          costPerBaseUnit: base.costPerBaseUnit,
        });
        base.batchId = batch.id;
      } else {
        base.isNewBatch = true;
      }
      return { ...base, valid: true };
    } catch (error) {
      return { ...base, valid: false, error: (error as Error).message };
    }
  }

  private async existingSessionKeys(manager: EntityManager, sessionId: string) {
    const rows = await manager.query(
      `SELECT b.product_id, b.batch_number, b.expiry_date
       FROM opening_stock_items oi JOIN batches b ON b.id = oi.batch_id
       WHERE oi.opening_stock_session_id = $1`,
      [sessionId],
    );
    return new Set<string>(
      rows.map(
        (r) => `${r.product_id}|${r.batch_number ?? ''}|${r.expiry_date ? String(r.expiry_date).slice(0, 10) : ''}`,
      ),
    );
  }

  async importRows(id: string, dto: BulkOpeningItemsDto, actor: AuthUser) {
    if (!dto.commit) {
      const session = await this.getSessionRow(this.dataSource.manager, id);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Import is only available for draft sessions');
      }
      const seen = await this.existingSessionKeys(this.dataSource.manager, id);
      const results: ResolvedImportRow[] = [];
      for (let i = 0; i < dto.rows.length; i++) {
        results.push(
          await this.resolveImportRow(this.dataSource.manager, id, dto.rows[i], i + 1, seen, false),
        );
      }
      return { committed: false, valid: results.every((r) => r.valid), results };
    }

    return this.dataSource.transaction(async (manager) => {
      const session = await this.getSessionRow(manager, id, true);
      if (session.status !== OpeningStockStatus.DRAFT) {
        throw new ConflictException('Import is only available for draft sessions');
      }
      const seen = await this.existingSessionKeys(manager, id);
      const results: ResolvedImportRow[] = [];
      for (let i = 0; i < dto.rows.length; i++) {
        results.push(await this.resolveImportRow(manager, id, dto.rows[i], i + 1, seen, true));
      }
      if (results.some((r) => !r.valid)) {
        throw new BadRequestException({
          message: 'Import contains invalid rows; resolve them before confirming',
          errors: results.filter((r) => !r.valid),
        });
      }
      for (const row of results) {
        await this.insertItem(manager, session, {
          productId: row.productId,
          unitId: row.unitId,
          batchId: row.batchId as string,
          quantity: row.quantity,
          factorToBase: row.factorToBase,
          baseQuantity: row.baseQuantity,
          costPerBaseUnit: row.costPerBaseUnit,
        });
      }
      await this.audit.record({
        userId: actor.id,
        action: 'opening_stock.imported',
        tableName: 'opening_stock_sessions',
        recordId: id,
        newValues: { rows: results.length },
        manager,
      });
      return { committed: true, valid: true, results };
    });
  }
}
