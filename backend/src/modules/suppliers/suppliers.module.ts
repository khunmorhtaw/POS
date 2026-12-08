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
import { DataSource } from 'typeorm';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { UserRole } from '../../common/enums';
import { AuditService } from '../audit-logs/audit.service';
import { CreateSupplierDto, UpdateSupplierDto } from './supplier.dto';

@Injectable()
class SuppliersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: PaginationDto) {
    const params: unknown[] = [];
    let where = '';
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      where = `WHERE (name ILIKE $1 OR phone ILIKE $1)`;
    }
    const count = await this.dataSource.query(`SELECT count(*)::int AS count FROM suppliers ${where}`, params);
    const dataParams = [...params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT s.id, s.name, s.phone, s.address, s.created_at AS "createdAt", s.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM purchases p WHERE p.supplier_id = s.id) AS "purchaseCount"
       FROM suppliers s ${where} ORDER BY s.name
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async create(dto: CreateSupplierDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `INSERT INTO suppliers (name, phone, address) VALUES ($1, $2, $3)
         RETURNING id, name, phone, address, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name.trim(), dto.phone?.trim() || null, dto.address?.trim() || null],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'supplier.created',
        tableName: 'suppliers',
        recordId: rows[0].id,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async update(id: string, dto: UpdateSupplierDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const current = await manager.query(`SELECT * FROM suppliers WHERE id = $1`, [id]);
      if (!current[0]) throw new NotFoundException('Supplier not found');
      const rows = await manager.query(
        `UPDATE suppliers SET name = $1, phone = $2, address = $3, updated_at = now()
         WHERE id = $4
         RETURNING id, name, phone, address, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [
          dto.name?.trim() ?? current[0].name,
          dto.phone === undefined ? current[0].phone : dto.phone?.trim() || null,
          dto.address === undefined ? current[0].address : dto.address?.trim() || null,
          id,
        ],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'supplier.updated',
        tableName: 'suppliers',
        recordId: id,
        oldValues: current[0],
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async remove(id: string, actor: AuthUser) {
    const referenced = await this.dataSource.query(
      `SELECT 1 FROM purchases WHERE supplier_id = $1 LIMIT 1`,
      [id],
    );
    if (referenced.length) {
      throw new ConflictException('Supplier has purchases and cannot be deleted');
    }
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`DELETE FROM suppliers WHERE id = $1 RETURNING *`, [id]);
      if (!rows[0]) throw new NotFoundException('Supplier not found');
      await this.audit.record({
        userId: actor.id,
        action: 'supplier.deleted',
        tableName: 'suppliers',
        recordId: id,
        oldValues: rows[0],
        manager,
      });
    });
    return { success: true };
  }
}

@ApiTags('Suppliers')
@ApiBearerAuth()
@Controller('suppliers')
class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get()
  findAll(@Query() query: PaginationDto) {
    return this.service.findAll(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post()
  create(@Body() dto: CreateSupplierDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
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
  controllers: [SuppliersController],
  providers: [SuppliersService],
})
export class SuppliersModule {}
