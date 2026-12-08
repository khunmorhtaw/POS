import { Controller, Get, Global, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { AuditService } from './audit.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@Controller('audit-logs')
@Roles(UserRole.OWNER, UserRole.MANAGER)
class AuditLogsController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  async findAll(
    @Query('page') page = '1',
    @Query('limit') limit = '50',
    @Query('tableName') tableName?: string,
    @Query('action') action?: string,
  ) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const params: unknown[] = [];
    let where = 'WHERE 1=1';
    if (tableName) {
      params.push(tableName);
      where += ` AND table_name = $${params.length}`;
    }
    if (action) {
      params.push(`%${action}%`);
      where += ` AND action ILIKE $${params.length}`;
    }
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM audit_logs ${where}`,
      params,
    );
    params.push(l, (p - 1) * l);
    const rows = await this.dataSource.query(
      `SELECT a.id, a.user_id AS "userId", u.name AS "userName", a.action, a.table_name AS "tableName",
              a.record_id AS "recordId", a.old_values AS "oldValues", a.new_values AS "newValues",
              a.created_at AS "createdAt"
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
       ${where} ORDER BY a.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      data: rows,
      meta: { page: p, limit: l, total: count[0].count, totalPages: Math.max(1, Math.ceil(count[0].count / l)) },
    };
  }
}

@Global()
@Module({
  controllers: [AuditLogsController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditLogsModule {}
