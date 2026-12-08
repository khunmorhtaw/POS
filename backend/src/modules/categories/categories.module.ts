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

class CreateCategoryDto {
  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;
}

class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}

@Injectable()
class CategoriesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async findAll(search?: string) {
    const params: unknown[] = [];
    let where = '';
    if (search) {
      params.push(`%${search}%`);
      where = `WHERE name ILIKE $1`;
    }
    return this.dataSource.query(
      `SELECT c.id, c.name, c.description, c.created_at AS "createdAt", c.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM products p WHERE p.category_id = c.id) AS "productCount"
       FROM categories c ${where} ORDER BY c.name`,
      params,
    );
  }

  async create(dto: CreateCategoryDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `INSERT INTO categories (name, description) VALUES ($1, $2)
         RETURNING id, name, description, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name.trim(), dto.description?.trim() || null],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'category.created',
        tableName: 'categories',
        recordId: rows[0].id,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async update(id: string, dto: UpdateCategoryDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM categories WHERE id = $1`, [id]);
      if (!rows[0]) throw new NotFoundException('Category not found');
      const current = rows[0];
      const updated = await manager.query(
        `UPDATE categories SET name = $1, description = $2, updated_at = now()
         WHERE id = $3
         RETURNING id, name, description, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [dto.name?.trim() ?? current.name, dto.description === undefined ? current.description : dto.description, id],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'category.updated',
        tableName: 'categories',
        recordId: id,
        oldValues: current,
        newValues: updated[0],
        manager,
      });
      return updated[0];
    });
  }

  async remove(id: string, actor: AuthUser) {
    const referenced = await this.dataSource.query(
      `SELECT 1 FROM products WHERE category_id = $1 LIMIT 1`,
      [id],
    );
    if (referenced.length) {
      throw new ConflictException('Category has products and cannot be deleted');
    }
    await this.dataSource.transaction(async (manager) => {
      const deleted = await manager.query(`DELETE FROM categories WHERE id = $1 RETURNING id, name`, [id]);
      if (!deleted[0]) throw new NotFoundException('Category not found');
      await this.audit.record({
        userId: actor.id,
        action: 'category.deleted',
        tableName: 'categories',
        recordId: id,
        oldValues: deleted[0],
        manager,
      });
    });
    return { success: true };
  }
}

@ApiTags('Categories')
@ApiBearerAuth()
@Controller('categories')
class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  findAll(@Query('search') search?: string) {
    return this.service.findAll(search);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER)
  @Post()
  create(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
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
  controllers: [CategoriesController],
  providers: [CategoriesService],
})
export class CategoriesModule {}
