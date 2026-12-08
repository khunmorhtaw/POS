import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { UserRole } from '../../common/enums';
import { AuditService } from '../audit-logs/audit.service';

class CreateCustomerDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;
}

class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;
}

@Injectable()
class CustomersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: PaginationDto) {
    const params: unknown[] = [];
    let where = '';
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where = `WHERE co.name ILIKE $1 OR co.phone ILIKE $1`;
    }
    const count = await this.dataSource.query(`SELECT count(*)::int AS count FROM customers co ${where}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT co.id, co.name, co.phone, co.created_at AS "createdAt", co.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM sales s WHERE s.customer_id = co.id) AS "saleCount",
              (SELECT COALESCE(sum(s.total_amount), 0)::float8 FROM sales s
               WHERE s.customer_id = co.id AND s.status = 'completed') AS "totalSpent"
       FROM customers co ${where} ORDER BY co.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async create(dto: CreateCustomerDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `INSERT INTO customers (name, phone) VALUES ($1, $2)
         RETURNING id, name, phone, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name?.trim() || null, dto.phone?.trim() || null],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'customer.created',
        tableName: 'customers',
        recordId: rows[0].id,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async update(id: string, dto: UpdateCustomerDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const current = await manager.query(`SELECT * FROM customers WHERE id = $1`, [id]);
      if (!current[0]) throw new NotFoundException('Customer not found');
      const rows = await manager.query(
        `UPDATE customers SET name = $1, phone = $2, updated_at = now() WHERE id = $3
         RETURNING id, name, phone, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [
          dto.name === undefined ? current[0].name : dto.name?.trim() || null,
          dto.phone === undefined ? current[0].phone : dto.phone?.trim() || null,
          id,
        ],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'customer.updated',
        tableName: 'customers',
        recordId: id,
        oldValues: current[0],
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async remove(id: string, actor: AuthUser) {
    const referenced = await this.dataSource.query(`SELECT 1 FROM sales WHERE customer_id = $1 LIMIT 1`, [id]);
    if (referenced.length) throw new ConflictException('Customer has sales and cannot be deleted');
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`DELETE FROM customers WHERE id = $1 RETURNING *`, [id]);
      if (!rows[0]) throw new NotFoundException('Customer not found');
      await this.audit.record({
        userId: actor.id,
        action: 'customer.deleted',
        tableName: 'customers',
        recordId: id,
        oldValues: rows[0],
        manager,
      });
    });
    return { success: true };
  }
}

@ApiTags('Customers')
@ApiBearerAuth()
@Controller('customers')
class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Get()
  findAll(@Query() query: PaginationDto) {
    return this.service.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER)
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.service.remove(id, user);
  }
}

@Module({
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
