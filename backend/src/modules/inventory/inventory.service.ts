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
import { StockMovementType } from '../../common/enums';
import { round3 } from '../../common/utils/decimal';
import { AuditService } from '../audit-logs/audit.service';
import { SettingsService } from '../settings/settings.module';
import {
  AdjustStockDto,
  ListBatchesDto,
  ListMovementsDto,
  StockOverviewDto,
  UpdateBatchDto,
} from './dto/inventory.dto';

const OUTBOUND = new Set<StockMovementType>([
  StockMovementType.ADJUSTMENT_OUT,
  StockMovementType.DAMAGE,
  StockMovementType.EXPIRED,
]);

@Injectable()
export class InventoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  private normalizeOptional(value?: string | null) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  async getStockOverview(query: StockOverviewDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      const p = `$${params.length}`;
      where.push(`(p.name ILIKE ${p} OR c.name ILIKE ${p} OR base.name ILIKE ${p})`);
    }
    if (query.categoryId) {
      params.push(query.categoryId);
      where.push(`p.category_id = $${params.length}`);
    }
    if (query.lowStock) where.push('COALESCE(stock.quantity, 0) < p.reorder_level');
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const from = `
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN LATERAL (
        SELECT name FROM product_units pu
        WHERE pu.product_id = p.id AND pu.is_base_unit AND pu.is_active LIMIT 1
      ) base ON true
      LEFT JOIN LATERAL (
        SELECT sum(b.quantity) AS quantity,
               sum(b.quantity * COALESCE(b.cost_per_base_unit, 0)) AS value,
               count(*) FILTER (WHERE b.quantity > 0) AS batch_count
        FROM batches b WHERE b.product_id = p.id
      ) stock ON true
    `;
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count ${from} ${whereSql}`,
      params,
    );
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT p.id AS "productId", p.name, c.name AS "categoryName",
              base.name AS "baseUnit", p.reorder_level::float8 AS "reorderLevel",
              COALESCE(stock.quantity, 0)::float8 AS "stockQuantity",
              COALESCE(stock.value, 0)::float8 AS "stockValue",
              COALESCE(stock.batch_count, 0)::int AS "batchCount",
              (COALESCE(stock.quantity, 0) < p.reorder_level) AS "isLowStock",
              p.is_active AS "isActive"
       ${from} ${whereSql}
       ORDER BY (COALESCE(stock.quantity, 0) < p.reorder_level) DESC, p.name
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async getBatches(query: ListBatchesDto) {
    const threshold = await this.settings.get<number>('near_expiry_days', 90);
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      const p = `$${params.length}`;
      where.push(`(p.name ILIKE ${p} OR b.batch_number ILIKE ${p})`);
    }
    if (query.productId) {
      params.push(query.productId);
      where.push(`b.product_id = $${params.length}`);
    }
    if (query.status === 'expired') where.push(`b.expiry_date < CURRENT_DATE`);
    if (query.status === 'near_expiry') {
      params.push(threshold);
      where.push(`b.expiry_date >= CURRENT_DATE AND b.expiry_date <= CURRENT_DATE + $${params.length}::int`);
    }
    if (query.status === 'valid') where.push(`b.expiry_date >= CURRENT_DATE`);
    if (query.status === 'unknown') where.push(`b.expiry_date IS NULL`);
    if (query.hasStock) where.push(`b.quantity > 0`);
    if (query.expiryFrom) {
      params.push(query.expiryFrom);
      where.push(`b.expiry_date >= $${params.length}`);
    }
    if (query.expiryTo) {
      params.push(query.expiryTo);
      where.push(`b.expiry_date <= $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `
      FROM batches b
      JOIN products p ON p.id = b.product_id
      JOIN categories c ON c.id = p.category_id
    `;
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count ${from} ${whereSql}`,
      params,
    );
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT b.id, b.product_id AS "productId", p.name AS "productName",
              c.name AS "categoryName", b.batch_number AS "batchNumber",
              b.expiry_date AS "expiryDate", b.quantity::float8 AS quantity,
              b.cost_per_base_unit::float8 AS "costPerBaseUnit",
              (b.quantity * COALESCE(b.cost_per_base_unit, 0))::float8 AS "stockValue",
              (b.expiry_date - CURRENT_DATE)::int AS "daysToExpiry",
              b.created_at AS "createdAt", b.updated_at AS "updatedAt"
       ${from} ${whereSql}
       ORDER BY b.expiry_date ASC NULLS LAST, b.created_at ASC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  private batchDetailQuery = `
    SELECT b.id, b.product_id AS "productId", p.name AS "productName",
           c.name AS "categoryName", b.batch_number AS "batchNumber",
           b.expiry_date AS "expiryDate", b.quantity::float8 AS quantity,
           b.cost_per_base_unit::float8 AS "costPerBaseUnit",
           (b.quantity * COALESCE(b.cost_per_base_unit, 0))::float8 AS "stockValue",
           (b.expiry_date - CURRENT_DATE)::int AS "daysToExpiry",
           b.created_at AS "createdAt", b.updated_at AS "updatedAt"
    FROM batches b
    JOIN products p ON p.id = b.product_id
    JOIN categories c ON c.id = p.category_id
    WHERE b.id = $1
  `;

  async getBatch(id: string) {
    const rows = await this.dataSource.query(this.batchDetailQuery, [id]);
    if (!rows[0]) throw new NotFoundException('Batch not found');
    return rows[0];
  }

  async getExpiryAlerts() {
    const threshold = await this.settings.get<number>('near_expiry_days', 90);
    const base = `
      SELECT b.id, b.product_id AS "productId", p.name AS "productName",
             b.batch_number AS "batchNumber", b.expiry_date AS "expiryDate",
             b.quantity::float8 AS quantity,
             (b.expiry_date - CURRENT_DATE)::int AS "daysToExpiry"
      FROM batches b JOIN products p ON p.id = b.product_id
      WHERE b.quantity > 0 AND b.expiry_date IS NOT NULL
    `;
    const expired = await this.dataSource.query(
      `${base} AND b.expiry_date < CURRENT_DATE ORDER BY b.expiry_date`,
    );
    const nearExpiry = await this.dataSource.query(
      `${base} AND b.expiry_date >= CURRENT_DATE AND b.expiry_date <= CURRENT_DATE + $1::int
       ORDER BY b.expiry_date`,
      [threshold],
    );
    const unknown = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM batches WHERE quantity > 0 AND expiry_date IS NULL`,
    );
    return {
      thresholdDays: threshold,
      expired,
      nearExpiry,
      counts: {
        expired: expired.length,
        nearExpiry: nearExpiry.length,
        unknownExpiry: unknown[0].count,
      },
    };
  }

  async getMovements(query: ListMovementsDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      const p = `$${params.length}`;
      where.push(`(p.name ILIKE ${p} OR b.batch_number ILIKE ${p} OR sm.notes ILIKE ${p})`);
    }
    if (query.productId) {
      params.push(query.productId);
      where.push(`sm.product_id = $${params.length}`);
    }
    if (query.batchId) {
      params.push(query.batchId);
      where.push(`sm.batch_id = $${params.length}`);
    }
    if (query.movementType) {
      params.push(query.movementType);
      where.push(`sm.movement_type = $${params.length}::stock_movement_type`);
    }
    if (query.userId) {
      params.push(query.userId);
      where.push(`sm.created_by = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`sm.created_at >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`sm.created_at < ($${params.length}::date + 1)`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `
      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      JOIN batches b ON b.id = sm.batch_id
      LEFT JOIN users u ON u.id = sm.created_by
    `;
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count ${from} ${whereSql}`,
      params,
    );
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT sm.id, sm.product_id AS "productId", p.name AS "productName",
              sm.batch_id AS "batchId", b.batch_number AS "batchNumber",
              b.expiry_date AS "expiryDate", sm.movement_type AS "movementType",
              sm.quantity_change::float8 AS "quantityChange",
              sm.reference_type AS "referenceType", sm.reference_id AS "referenceId",
              sm.created_by AS "createdBy", u.name AS "userName", sm.notes,
              sm.created_at AS "createdAt"
       ${from} ${whereSql}
       ORDER BY sm.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async updateBatch(id: string, dto: UpdateBatchDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM batches WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new NotFoundException('Batch not found');
      const current = rows[0];
      const fields: string[] = [];
      const values: unknown[] = [];
      const set = (column: string, value: unknown) => {
        values.push(value);
        fields.push(`${column} = $${values.length}`);
      };
      if (dto.batchNumber !== undefined) set('batch_number', this.normalizeOptional(dto.batchNumber));
      if (dto.expiryDate !== undefined) set('expiry_date', dto.expiryDate || null);
      if (dto.costPerBaseUnit !== undefined) set('cost_per_base_unit', dto.costPerBaseUnit);
      if (fields.length === 0) return this.getBatch(id);
      values.push(id);
      await manager.query(
        `UPDATE batches SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
        values,
      );
      await this.audit.record({
        userId: actor.id,
        action: 'batch.updated',
        tableName: 'batches',
        recordId: id,
        oldValues: current,
        newValues: { ...dto },
        manager,
      });
      const updated = await manager.query(this.batchDetailQuery, [id]);
      return updated[0];
    });
  }

  async adjust(dto: AdjustStockDto, actor: AuthUser) {
    const isOutbound =
      OUTBOUND.has(dto.movementType) ||
      dto.movementType === StockMovementType.PURCHASE_RETURN;
    const allowed = [
      StockMovementType.ADJUSTMENT_IN,
      StockMovementType.ADJUSTMENT_OUT,
      StockMovementType.DAMAGE,
      StockMovementType.EXPIRED,
    ];
    if (!allowed.includes(dto.movementType)) {
      throw new BadRequestException('Invalid adjustment movement type');
    }
    const delta = isOutbound ? -Math.abs(dto.quantity) : Math.abs(dto.quantity);
    if (delta === 0) throw new BadRequestException('Quantity must be non-zero');

    const movementId = await this.dataSource.transaction(async (manager) => {
      const product = await manager.query(`SELECT id FROM products WHERE id = $1`, [dto.productId]);
      if (!product[0]) throw new NotFoundException('Product not found');

      let batchId = dto.batchId;
      if (batchId) {
        const batch = await manager.query(
          `SELECT id, product_id FROM batches WHERE id = $1 FOR UPDATE`,
          [batchId],
        );
        if (!batch[0]) throw new NotFoundException('Batch not found');
        if (batch[0].product_id !== dto.productId) {
          throw new BadRequestException('Batch does not belong to the selected product');
        }
      } else if (isOutbound) {
        throw new BadRequestException('A batch is required for stock reductions');
      } else {
        const batch = await this.findOrCreateBatch(manager, {
          productId: dto.productId,
          batchNumber: dto.batchNumber,
          expiryDate: dto.expiryDate,
          costPerBaseUnit: dto.costPerBaseUnit,
        });
        batchId = batch.id;
      }

      if (!batchId) throw new BadRequestException('A batch is required');
      await this.changeBatchQuantity(manager, batchId, delta);
      if (dto.costPerBaseUnit !== undefined && !isOutbound) {
        await manager.query(`UPDATE batches SET cost_per_base_unit = $1, updated_at = now() WHERE id = $2`, [
          dto.costPerBaseUnit,
          batchId,
        ]);
      }
      const id = await this.recordMovement(manager, {
        productId: dto.productId,
        batchId,
        movementType: dto.movementType,
        quantityChange: delta,
        referenceType: 'stock_adjustment',
        referenceId: batchId,
        createdBy: actor.id,
        notes: dto.notes,
      });
      await this.audit.record({
        userId: actor.id,
        action: 'stock.adjusted',
        tableName: 'stock_movements',
        recordId: id,
        newValues: { ...dto, quantityChange: delta, batchId },
        manager,
      });
      return id;
    });

    return { id: movementId, success: true };
  }

  async lockBatch(manager: EntityManager, batchId: string) {
    const rows = await manager.query(
      `SELECT id, product_id, batch_number, expiry_date, quantity, cost_per_base_unit
       FROM batches WHERE id = $1 FOR UPDATE`,
      [batchId],
    );
    if (!rows[0]) throw new NotFoundException('Batch not found');
    return rows[0];
  }

  async changeBatchQuantity(manager: EntityManager, batchId: string, delta: number) {
    const batch = await this.lockBatch(manager, batchId);
    const next = new Decimal(batch.quantity).plus(delta);
    if (next.lt(0)) {
      throw new ConflictException(
        `Insufficient stock in batch ${batch.batch_number ?? batch.id}: available ${batch.quantity}`,
      );
    }
    const quantity = round3(next.toNumber());
    await manager.query(
      `UPDATE batches SET quantity = $1, updated_at = now() WHERE id = $2`,
      [quantity, batchId],
    );
    return quantity;
  }

  async findOrCreateBatch(
    manager: EntityManager,
    data: {
      productId: string;
      batchNumber?: string | null;
      expiryDate?: string | null;
      costPerBaseUnit?: number | null;
    },
  ) {
    const batchNumber = this.normalizeOptional(data.batchNumber);
    const expiryDate = data.expiryDate || null;
    const rows = await manager.query(
      `SELECT * FROM batches
       WHERE product_id = $1 AND batch_number IS NOT DISTINCT FROM $2 AND expiry_date IS NOT DISTINCT FROM $3`,
      [data.productId, batchNumber, expiryDate],
    );
    if (rows[0]) return rows[0];
    try {
      const inserted = await manager.query(
        `INSERT INTO batches (product_id, batch_number, expiry_date, cost_per_base_unit)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [data.productId, batchNumber, expiryDate, data.costPerBaseUnit ?? null],
      );
      return inserted[0];
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        const existing = await manager.query(
          `SELECT * FROM batches
           WHERE product_id = $1 AND batch_number IS NOT DISTINCT FROM $2 AND expiry_date IS NOT DISTINCT FROM $3`,
          [data.productId, batchNumber, expiryDate],
        );
        if (existing[0]) return existing[0];
      }
      throw error;
    }
  }

  async recordMovement(
    manager: EntityManager,
    data: {
      productId: string;
      batchId: string;
      movementType: StockMovementType;
      quantityChange: number;
      referenceType: string;
      referenceId: string;
      createdBy: string;
      notes?: string | null;
    },
  ) {
    if (data.quantityChange === 0) throw new BadRequestException('Stock movement quantity cannot be zero');
    const rows = await manager.query(
      `INSERT INTO stock_movements
        (product_id, batch_id, movement_type, quantity_change, reference_type, reference_id, created_by, notes)
       VALUES ($1, $2, $3::stock_movement_type, $4, $5, $6, $7, $8) RETURNING id`,
      [
        data.productId,
        data.batchId,
        data.movementType,
        round3(data.quantityChange),
        data.referenceType,
        data.referenceId,
        data.createdBy,
        data.notes?.trim() || null,
      ],
    );
    return rows[0].id as string;
  }
}
