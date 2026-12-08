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
import { UserRole } from '../../common/enums';
import { AuditService } from '../audit-logs/audit.service';

class CreateBrandDto {
  @IsString()
  @MaxLength(100)
  name: string;
}

class UpdateBrandDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}

@Injectable()
class BrandsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async findAll(search?: string) {
    const params: unknown[] = [];
    let where = '';
    if (search) {
      params.push(`%${search}%`);
      where = `WHERE b.name ILIKE $1`;
    }
    return this.dataSource.query(
      `SELECT b.id, b.name, b.created_at AS "createdAt", b.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM products p WHERE p.brand_id = b.id) AS "productCount"
       FROM brands b ${where} ORDER BY b.name`,
      params,
    );
  }

  async create(dto: CreateBrandDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `INSERT INTO brands (name) VALUES ($1)
         RETURNING id, name, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name.trim()],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'brand.created',
        tableName: 'brands',
        recordId: rows[0].id,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async update(id: string, dto: UpdateBrandDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM brands WHERE id = $1`, [id]);
      if (!rows[0]) throw new NotFoundException('Brand not found');
      const updated = await manager.query(
        `UPDATE brands SET name = $1, updated_at = now() WHERE id = $2
         RETURNING id, name, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name?.trim() ?? rows[0].name, id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'brand.updated',
        tableName: 'brands',
        recordId: id,
        oldValues: rows[0],
        newValues: updated[0],
        manager,
      });
      return updated[0];
    });
  }

  async remove(id: string, actor: AuthUser) {
    const referenced = await this.dataSource.query(`SELECT 1 FROM products WHERE brand_id = $1 LIMIT 1`, [id]);
    if (referenced.length) throw new ConflictException('Brand has products and cannot be deleted');
    await this.dataSource.transaction(async (manager) => {
      const deleted = await manager.query(`DELETE FROM brands WHERE id = $1 RETURNING id, name`, [id]);
      if (!deleted[0]) throw new NotFoundException('Brand not found');
      await this.audit.record({
        userId: actor.id,
        action: 'brand.deleted',
        tableName: 'brands',
        recordId: id,
        oldValues: deleted[0],
        manager,
      });
    });
    return { success: true };
  }
}

@ApiTags('Brands')
@ApiBearerAuth()
@Controller('brands')
class BrandsController {
  constructor(private readonly service: BrandsService) {}

  @Get()
  findAll(@Query('search') search?: string) {
    return this.service.findAll(search);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER)
  @Post()
  create(@Body() dto: CreateBrandDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBrandDto,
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
  controllers: [BrandsController],
  providers: [BrandsService],
})
export class BrandsModule {}
