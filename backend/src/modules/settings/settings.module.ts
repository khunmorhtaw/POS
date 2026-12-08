import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Global,
  Injectable,
  Module,
  Param,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { AuditService } from '../audit-logs/audit.service';

const VALIDATORS: Record<string, (value: unknown) => boolean> = {
  pharmacy_name: (v) => typeof v === 'string' && v.trim().length > 0,
  currency: (v) => typeof v === 'string' && v.trim().length > 0,
  near_expiry_days: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 3650,
  allow_sale_unknown_expiry: (v) => typeof v === 'boolean',
  default_tax_rate: (v) => typeof v === 'number' && (v as number) >= 0 && (v as number) <= 100,
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async getAll() {
    const rows = await this.dataSource.query(`SELECT key, value, updated_at AS "updatedAt" FROM settings ORDER BY key`);
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  async get<T>(key: string, fallback: T): Promise<T> {
    const rows = await this.dataSource.query(`SELECT value FROM settings WHERE key = $1`, [key]);
    return (rows[0]?.value as T) ?? fallback;
  }

  async update(key: string, value: unknown, actor: AuthUser) {
    const validator = VALIDATORS[key];
    if (!validator) throw new BadRequestException('Unknown setting');
    if (!validator(value)) throw new BadRequestException(`Invalid value for setting ${key}`);
    return this.dataSource.transaction(async (manager) => {
      const old = await manager.query(`SELECT value FROM settings WHERE key = $1`, [key]);
      const rows = await manager.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
         RETURNING key, value, updated_at AS "updatedAt"`,
        [key, JSON.stringify(value)],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'setting.updated',
        tableName: 'settings',
        recordId: rows[0].key,
        oldValues: { value: old[0]?.value ?? null },
        newValues: { value },
        manager,
      });
      return rows[0];
    });
  }
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  getAll() {
    return this.settingsService.getAll();
  }

  @Roles(UserRole.OWNER)
  @Patch(':key')
  update(@Param('key') key: string, @Body('value') value: unknown, @CurrentUser() user: AuthUser) {
    return this.settingsService.update(key, value, user);
  }
}

@Global()
@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
