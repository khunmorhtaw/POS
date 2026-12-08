import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { SettingsService } from '../settings/settings.module';

class ReportRangeDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;
}

function range(query: ReportRangeDto, defaultDays = 30) {
  const to = query.to ?? new Date().toISOString().slice(0, 10);
  const fromDate = new Date(`${to}T00:00:00.000Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - (defaultDays - 1));
  return { from: query.from ?? fromDate.toISOString().slice(0, 10), to };
}

@Injectable()
class ReportsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SettingsService,
  ) {}

  async dashboard() {
    const threshold = await this.settings.get<number>('near_expiry_days', 90);
    const [today] = await this.dataSource.query(
      `SELECT count(*)::int AS "salesCount",
              COALESCE(sum(total_amount), 0)::float8 AS "totalSales",
              COALESCE(sum(discount_amount), 0)::float8 AS "totalDiscount",
              COALESCE(sum(tax_amount), 0)::float8 AS "totalTax"
       FROM sales WHERE status = 'completed' AND created_at >= CURRENT_DATE`,
    );
    const [todayPayments] = await this.dataSource.query(
      `SELECT COALESCE(sum(p.amount), 0)::float8 AS "amount"
       FROM payments p JOIN sales s ON s.id = p.sale_id
       WHERE s.status = 'completed' AND p.paid_at >= CURRENT_DATE`,
    );
    const series = await this.dataSource.query(
      `SELECT d::date AS date,
              COALESCE(s.count, 0)::int AS "salesCount",
              COALESCE(s.total, 0)::float8 AS total
       FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') d
       LEFT JOIN (
         SELECT date_trunc('day', created_at)::date AS day,
                count(*) AS count, sum(total_amount) AS total
         FROM sales WHERE status = 'completed' AND created_at >= CURRENT_DATE - INTERVAL '6 days'
         GROUP BY 1
       ) s ON s.day = d::date
       ORDER BY d`,
    );
    const lowStock = await this.dataSource.query(
      `SELECT p.id, p.name, COALESCE(stock.qty, 0)::float8 AS "stockQuantity",
              p.reorder_level::float8 AS "reorderLevel",
              COALESCE(base.name, '-') AS "baseUnit"
       FROM products p
       LEFT JOIN LATERAL (SELECT sum(quantity) qty FROM batches b WHERE b.product_id = p.id) stock ON true
       LEFT JOIN LATERAL (
         SELECT name FROM product_units pu WHERE pu.product_id = p.id AND pu.is_base_unit LIMIT 1
       ) base ON true
       WHERE p.is_active AND COALESCE(stock.qty, 0) < p.reorder_level
       ORDER BY (p.reorder_level - COALESCE(stock.qty, 0)) DESC LIMIT 8`,
    );
    const [lowStockCount] = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM products p
       LEFT JOIN LATERAL (SELECT sum(quantity) qty FROM batches b WHERE b.product_id = p.id) stock ON true
       WHERE p.is_active AND COALESCE(stock.qty, 0) < p.reorder_level`,
    );
    const [expiry] = await this.dataSource.query(
      `SELECT
        count(*) FILTER (WHERE expiry_date < CURRENT_DATE)::int AS expired,
        count(*) FILTER (WHERE expiry_date >= CURRENT_DATE AND expiry_date <= CURRENT_DATE + $1::int)::int AS "nearExpiry",
        count(*) FILTER (WHERE expiry_date IS NULL)::int AS "unknown"
       FROM batches WHERE quantity > 0`,
      [threshold],
    );
    const [inventory] = await this.dataSource.query(
      `SELECT COALESCE(sum(quantity), 0)::float8 AS quantity,
              COALESCE(sum(quantity * COALESCE(cost_per_base_unit, 0)), 0)::float8 AS value,
              count(*) FILTER (WHERE quantity > 0)::int AS "activeBatches"
       FROM batches`,
    );
    const recentSales = await this.dataSource.query(
      `SELECT s.id, s.sale_number AS "saleNumber", s.total_amount::float8 AS "totalAmount",
              s.status, s.created_at AS "createdAt", c.name AS "customerName"
       FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
       ORDER BY s.created_at DESC LIMIT 8`,
    );
    const recentMovements = await this.dataSource.query(
      `SELECT sm.id, sm.movement_type AS "movementType", sm.quantity_change::float8 AS "quantityChange",
              p.name AS "productName", b.batch_number AS "batchNumber", sm.created_at AS "createdAt"
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       JOIN batches b ON b.id = sm.batch_id
       ORDER BY sm.created_at DESC LIMIT 8`,
    );
    return {
      today: { ...today, payments: todayPayments.amount },
      series,
      lowStock,
      lowStockCount: lowStockCount.count,
      expiry: { ...expiry, thresholdDays: threshold },
      inventory,
      recentSales,
      recentMovements,
    };
  }

  async salesReport(query: ReportRangeDto) {
    const { from, to } = range(query);
    const [summary] = await this.dataSource.query(
      `SELECT
        count(*) FILTER (WHERE status = 'completed')::int AS "completedCount",
        count(*) FILTER (WHERE status = 'voided')::int AS "voidedCount",
        count(*) FILTER (WHERE status = 'refunded')::int AS "refundedCount",
        COALESCE(sum(total_amount) FILTER (WHERE status = 'completed'), 0)::float8 AS "totalSales",
        COALESCE(sum(subtotal) FILTER (WHERE status = 'completed'), 0)::float8 AS subtotal,
        COALESCE(sum(discount_amount) FILTER (WHERE status = 'completed'), 0)::float8 AS discount,
        COALESCE(sum(tax_amount) FILTER (WHERE status = 'completed'), 0)::float8 AS tax,
        COALESCE(avg(total_amount) FILTER (WHERE status = 'completed'), 0)::float8 AS "averageSale"
       FROM sales WHERE created_at >= $1::date AND created_at < ($2::date + 1)`,
      [from, to],
    );
    const daily = await this.dataSource.query(
      `SELECT d::date AS date,
              COALESCE(s.count, 0)::int AS "salesCount",
              COALESCE(s.total, 0)::float8 AS total,
              COALESCE(s.discount, 0)::float8 AS discount,
              COALESCE(s.tax, 0)::float8 AS tax
       FROM generate_series($1::date, $2::date, INTERVAL '1 day') d
       LEFT JOIN (
         SELECT date_trunc('day', created_at)::date AS day, count(*) AS count,
                sum(total_amount) AS total, sum(discount_amount) AS discount, sum(tax_amount) AS tax
         FROM sales WHERE status = 'completed' AND created_at >= $1::date AND created_at < ($2::date + 1)
         GROUP BY 1
       ) s ON s.day = d::date
       ORDER BY d`,
      [from, to],
    );
    const topProducts = await this.dataSource.query(
      `SELECT si.product_id AS "productId", p.name AS "productName",
              sum(si.base_quantity)::float8 AS "baseQuantity", sum(si.quantity)::float8 AS quantity,
              sum(si.line_total)::float8 AS revenue,
              sum(si.base_quantity * COALESCE(si.cost_per_base_unit_snapshot, 0))::float8 AS cogs
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN products p ON p.id = si.product_id
       WHERE s.status = 'completed' AND s.created_at >= $1::date AND s.created_at < ($2::date + 1)
       GROUP BY si.product_id, p.name
       ORDER BY revenue DESC LIMIT 20`,
      [from, to],
    );
    const payments = await this.dataSource.query(
      `SELECT p.payment_method AS "paymentMethod", count(*)::int AS count, sum(p.amount)::float8 AS amount
       FROM payments p JOIN sales s ON s.id = p.sale_id
       WHERE s.status = 'completed' AND s.created_at >= $1::date AND s.created_at < ($2::date + 1)
       GROUP BY p.payment_method ORDER BY amount DESC`,
      [from, to],
    );
    const byUser = await this.dataSource.query(
      `SELECT s.created_by AS "userId", u.name AS "userName", count(*)::int AS count,
              sum(s.total_amount)::float8 AS total
       FROM sales s JOIN users u ON u.id = s.created_by
       WHERE s.status = 'completed' AND s.created_at >= $1::date AND s.created_at < ($2::date + 1)
       GROUP BY s.created_by, u.name ORDER BY total DESC`,
      [from, to],
    );
    return { from, to, summary, daily, topProducts, payments, byUser };
  }

  async inventoryReport(query: ReportRangeDto) {
    const params: unknown[] = [];
    let where = '';
    if (query.categoryId) {
      params.push(query.categoryId);
      where = `WHERE p.category_id = $${params.length}`;
    }
    const products = await this.dataSource.query(
      `SELECT p.id, p.name, c.name AS "categoryName", COALESCE(base.name, '-') AS "baseUnit",
              COALESCE(stock.quantity, 0)::float8 AS quantity,
              COALESCE(stock.value, 0)::float8 AS "stockValue",
              COALESCE(stock.batch_count, 0)::int AS "batchCount",
              p.reorder_level::float8 AS "reorderLevel",
              (COALESCE(stock.quantity, 0) < p.reorder_level) AS "isLowStock",
              stock.nearest_expiry AS "nearestExpiry"
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN LATERAL (
         SELECT name FROM product_units pu
         WHERE pu.product_id = p.id AND pu.is_base_unit AND pu.is_active LIMIT 1
       ) base ON true
       LEFT JOIN LATERAL (
         SELECT sum(quantity) AS quantity,
                sum(quantity * COALESCE(cost_per_base_unit, 0)) AS value,
                count(*) FILTER (WHERE quantity > 0) AS batch_count,
                min(expiry_date) FILTER (WHERE quantity > 0 AND expiry_date IS NOT NULL) AS nearest_expiry
         FROM batches b WHERE b.product_id = p.id
       ) stock ON true
       ${where}
       ORDER BY "stockValue" DESC, p.name`,
      params,
    );
    const totals = products.reduce(
      (acc, product) => {
        acc.quantity += product.quantity;
        acc.stockValue += product.stockValue;
        acc.lowStock += product.isLowStock ? 1 : 0;
        acc.batches += product.batchCount;
        return acc;
      },
      { quantity: 0, stockValue: 0, lowStock: 0, batches: 0 },
    );
    return { products, totals };
  }

  async expiryReport(query: ReportRangeDto & { days?: number }) {
    const threshold =
      query.days && Number.isFinite(Number(query.days))
        ? Number(query.days)
        : await this.settings.get<number>('near_expiry_days', 90);
    const rows = await this.dataSource.query(
      `SELECT b.id, b.product_id AS "productId", p.name AS "productName",
              b.batch_number AS "batchNumber", b.expiry_date AS "expiryDate",
              b.quantity::float8 AS quantity,
              (b.quantity * COALESCE(b.cost_per_base_unit, 0))::float8 AS "stockValue",
              (b.expiry_date - CURRENT_DATE)::int AS "daysToExpiry",
              CASE WHEN b.expiry_date < CURRENT_DATE THEN 'expired'
                   WHEN b.expiry_date IS NULL THEN 'unknown'
                   ELSE 'near_expiry' END AS status
       FROM batches b JOIN products p ON p.id = b.product_id
       WHERE b.quantity > 0 AND (b.expiry_date IS NULL OR b.expiry_date <= CURRENT_DATE + $1::int)
       ORDER BY b.expiry_date ASC NULLS LAST`,
      [threshold],
    );
    const totals = {
      expired: rows.filter((r) => r.status === 'expired').length,
      nearExpiry: rows.filter((r) => r.status === 'near_expiry').length,
      unknown: rows.filter((r) => r.status === 'unknown').length,
      valueAtRisk: rows
        .filter((r) => r.status !== 'unknown')
        .reduce((sum, r) => sum + r.stockValue, 0),
    };
    return { thresholdDays: threshold, totals, batches: rows };
  }

  async purchaseReport(query: ReportRangeDto) {
    const { from, to } = range(query);
    const [summary] = await this.dataSource.query(
      `SELECT count(*)::int AS "purchaseCount",
              count(*) FILTER (WHERE status = 'pending')::int AS pending,
              count(*) FILTER (WHERE status = 'partially_received')::int AS "partiallyReceived",
              count(*) FILTER (WHERE status = 'received')::int AS received,
              COALESCE(sum((SELECT sum(i.quantity_ordered * i.cost_price) FROM purchase_items i WHERE i.purchase_id = p.id)), 0)::float8 AS "orderedValue"
       FROM purchases p WHERE purchase_date >= $1::date AND purchase_date <= $2::date`,
      [from, to],
    );
    const [received] = await this.dataSource.query(
      `SELECT COALESCE(sum(i.base_quantity * i.cost_per_base_unit), 0)::float8 AS "receivedValue",
              count(DISTINCT r.id)::int AS "receiptCount"
       FROM goods_receipt_items i
       JOIN goods_receipts r ON r.id = i.goods_receipt_id
       WHERE r.received_at >= $1::date AND r.received_at < ($2::date + 1)`,
      [from, to],
    );
    const bySupplier = await this.dataSource.query(
      `SELECT s.id AS "supplierId", s.name AS "supplierName", count(p.id)::int AS "purchaseCount",
              COALESCE(sum((SELECT sum(i.quantity_ordered * i.cost_price) FROM purchase_items i WHERE i.purchase_id = p.id)), 0)::float8 AS "orderedValue"
       FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id
         AND p.purchase_date >= $1::date AND p.purchase_date <= $2::date
       GROUP BY s.id, s.name ORDER BY "orderedValue" DESC`,
      [from, to],
    );
    const purchases = await this.dataSource.query(
      `SELECT p.id, p.purchase_number AS "purchaseNumber", p.status, p.purchase_date AS "purchaseDate",
              s.name AS "supplierName",
              (SELECT COALESCE(sum(i.quantity_ordered * i.cost_price), 0)::float8
               FROM purchase_items i WHERE i.purchase_id = p.id) AS "orderedValue",
              (SELECT COALESCE(sum(i.quantity_ordered), 0)::float8
               FROM purchase_items i WHERE i.purchase_id = p.id) AS "orderedUnits",
              (SELECT COALESCE(sum(i.quantity_received), 0)::float8
               FROM purchase_items i WHERE i.purchase_id = p.id) AS "receivedUnits"
       FROM purchases p JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.purchase_date >= $1::date AND p.purchase_date <= $2::date
       ORDER BY p.purchase_date DESC`,
      [from, to],
    );
    return { from, to, summary: { ...summary, ...received }, bySupplier, purchases };
  }

  async movementReport(query: ReportRangeDto) {
    const { from, to } = range(query);
    const params: unknown[] = [from, to];
    let productFilter = '';
    if (query.productId) {
      params.push(query.productId);
      productFilter = ` AND sm.product_id = $${params.length}`;
    }
    const byType = await this.dataSource.query(
      `SELECT sm.movement_type AS "movementType", count(*)::int AS count,
              sum(sm.quantity_change)::float8 AS "netQuantity",
              sum(CASE WHEN sm.quantity_change > 0 THEN sm.quantity_change ELSE 0 END)::float8 AS "inQuantity",
              sum(CASE WHEN sm.quantity_change < 0 THEN -sm.quantity_change ELSE 0 END)::float8 AS "outQuantity"
       FROM stock_movements sm
       WHERE sm.created_at >= $1::date AND sm.created_at < ($2::date + 1)${productFilter}
       GROUP BY sm.movement_type ORDER BY count DESC`,
      params,
    );
    const daily = await this.dataSource.query(
      `SELECT d::date AS date,
              COALESCE(m.in_qty, 0)::float8 AS "inQuantity",
              COALESCE(m.out_qty, 0)::float8 AS "outQuantity",
              COALESCE(m.count, 0)::int AS count
       FROM generate_series($1::date, $2::date, INTERVAL '1 day') d
       LEFT JOIN (
         SELECT date_trunc('day', created_at)::date AS day,
                sum(CASE WHEN quantity_change > 0 THEN quantity_change ELSE 0 END) AS in_qty,
                sum(CASE WHEN quantity_change < 0 THEN -quantity_change ELSE 0 END) AS out_qty,
                count(*) AS count
         FROM stock_movements
         WHERE created_at >= $1::date AND created_at < ($2::date + 1)${productFilter}
         GROUP BY 1
       ) m ON m.day = d::date
       ORDER BY d`,
      params,
    );
    const recent = await this.dataSource.query(
      `SELECT sm.id, sm.movement_type AS "movementType", sm.quantity_change::float8 AS "quantityChange",
              p.name AS "productName", b.batch_number AS "batchNumber",
              sm.reference_type AS "referenceType", sm.created_at AS "createdAt", u.name AS "userName"
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       JOIN batches b ON b.id = sm.batch_id
       LEFT JOIN users u ON u.id = sm.created_by
       WHERE sm.created_at >= $1::date AND sm.created_at < ($2::date + 1)${productFilter}
       ORDER BY sm.created_at DESC LIMIT 100`,
      params,
    );
    return { from, to, byType, daily, recent };
  }
}

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('dashboard')
  dashboard() {
    return this.service.dashboard();
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Get('sales')
  sales(@Query() query: ReportRangeDto) {
    return this.service.salesReport(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Get('inventory')
  inventory(@Query() query: ReportRangeDto) {
    return this.service.inventoryReport(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Get('expiry')
  expiry(@Query() query: ReportRangeDto) {
    return this.service.expiryReport(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Get('purchases')
  purchases(@Query() query: ReportRangeDto) {
    return this.service.purchaseReport(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Get('stock-movements')
  movements(@Query() query: ReportRangeDto) {
    return this.service.movementReport(query);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
