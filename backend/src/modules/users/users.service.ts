import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { UserRole } from '../../common/enums';
import { AuditService } from '../audit-logs/audit.service';
import { CreateUserDto, ResetPasswordDto, UpdateUserDto } from './dto/users.dto';

const USER_COLUMNS = `id, name, email, role, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"`;

@Injectable()
export class UsersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: PaginationDto) {
    const params: unknown[] = [];
    let where = 'WHERE 1=1';
    if (query.search) {
      params.push(`%${query.search}%`);
      where += ` AND (name ILIKE $${params.length} OR email ILIKE $${params.length})`;
    }
    const count = await this.dataSource.query(`SELECT count(*)::int AS count FROM users ${where}`, params);
    params.push(query.limit, (query.page - 1) * query.limit);
    const rows = await this.dataSource.query(
      `SELECT ${USER_COLUMNS} FROM users ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException('User not found');
    return rows[0];
  }

  private assertManagerCanManage(actor: AuthUser, targetRole: string) {
    if (actor.role === UserRole.MANAGER && targetRole === UserRole.OWNER) {
      throw new ForbiddenException('Managers cannot manage owner accounts');
    }
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    if (actor.role === UserRole.MANAGER && dto.role === UserRole.OWNER) {
      throw new ForbiddenException('Managers cannot create owner accounts');
    }
    const email = dto.email.trim().toLowerCase();
    const exists = await this.dataSource.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (exists.length) throw new ConflictException('Email is already registered');
    const hash = await bcrypt.hash(dto.password, 12);
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4) RETURNING ${USER_COLUMNS}`,
        [dto.name.trim(), email, hash, dto.role],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'user.created',
        tableName: 'users',
        recordId: rows[0].id,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const current = await this.findOne(id);
    this.assertManagerCanManage(actor, current.role);
    if (dto.role) this.assertManagerCanManage(actor, dto.role);

    if (current.role === UserRole.OWNER) {
      const ownerCount = await this.dataSource.query(
        `SELECT count(*)::int AS count FROM users WHERE role = 'owner' AND is_active = true`,
      );
      if (ownerCount[0].count <= 1 && (dto.isActive === false || (dto.role && dto.role !== UserRole.OWNER))) {
        throw new BadRequestException('The last active owner cannot be deactivated or demoted');
      }
    }
    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      const exists = await this.dataSource.query(
        'SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2',
        [email, id],
      );
      if (exists.length) throw new ConflictException('Email is already registered');
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown) => {
      values.push(value);
      fields.push(`${column} = $${values.length}`);
    };
    if (dto.name !== undefined) set('name', dto.name.trim());
    if (dto.email !== undefined) set('email', dto.email.trim().toLowerCase());
    if (dto.role !== undefined) set('role', dto.role);
    if (dto.isActive !== undefined) set('is_active', dto.isActive);
    if (fields.length === 0) return current;
    values.push(id);
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `UPDATE users SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING ${USER_COLUMNS}`,
        values,
      );
      await this.audit.record({
        userId: actor.id,
        action: 'user.updated',
        tableName: 'users',
        recordId: id,
        oldValues: current,
        newValues: rows[0],
        manager,
      });
      return rows[0];
    });
  }

  async resetPassword(id: string, dto: ResetPasswordDto, actor: AuthUser) {
    const current = await this.findOne(id);
    this.assertManagerCanManage(actor, current.role);
    const hash = await bcrypt.hash(dto.password, 12);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`UPDATE users SET password = $1, updated_at = now() WHERE id = $2`, [hash, id]);
      await this.audit.record({
        userId: actor.id,
        action: 'user.password_reset',
        tableName: 'users',
        recordId: id,
        manager,
      });
    });
    return { success: true };
  }
}
