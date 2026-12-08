import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import Decimal from 'decimal.js';
import { DataSource, EntityManager } from 'typeorm';
import { paginate } from '../../common/dto/pagination.dto';
import { round2 } from '../../common/utils/decimal';
import { ListPaymentsDto, PaymentInputDto } from './dto/payment.dto';

@Injectable()
export class PaymentsService {
  constructor(private readonly dataSource: DataSource) {}

  validate(payments: PaymentInputDto[], total: number) {
    if (payments.length === 0) throw new BadRequestException('At least one payment is required');
    const paid = payments.reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
    if (!paid.eq(total)) {
      throw new BadRequestException(
        `Payment total ${paid.toFixed(2)} does not match the amount due ${new Decimal(total).toFixed(2)}`,
      );
    }
    return round2(paid.toNumber());
  }

  async insert(
    manager: EntityManager,
    saleId: string,
    payments: PaymentInputDto[],
    paidAt: Date,
  ) {
    for (const payment of payments) {
      await manager.query(
        `INSERT INTO payments (sale_id, payment_method, amount, reference_number, paid_at)
         VALUES ($1, $2::payment_method, $3, $4, $5)`,
        [
          saleId,
          payment.paymentMethod,
          payment.amount,
          payment.referenceNumber?.trim() || null,
          paidAt,
        ],
      );
    }
  }

  async findAll(query: ListPaymentsDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where.push(`(s.sale_number ILIKE $${params.length} OR pay.reference_number ILIKE $${params.length})`);
    }
    if (query.saleId) {
      params.push(query.saleId);
      where.push(`pay.sale_id = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`pay.paid_at >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`pay.paid_at < ($${params.length}::date + 1)`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `FROM payments pay JOIN sales s ON s.id = pay.sale_id`;
    const count = await this.dataSource.query(`SELECT count(*)::int AS count ${from} ${whereSql}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT pay.id, pay.sale_id AS "saleId", s.sale_number AS "saleNumber",
              pay.payment_method AS "paymentMethod", pay.amount::float8 AS amount,
              pay.reference_number AS "referenceNumber", pay.paid_at AS "paidAt"
       ${from} ${whereSql} ORDER BY pay.paid_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }
}

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get()
  findAll(@Query() query: ListPaymentsDto) {
    return this.service.findAll(query);
  }
}

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
