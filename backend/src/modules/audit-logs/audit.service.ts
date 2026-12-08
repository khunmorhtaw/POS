import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { DataSource } from 'typeorm';

const SECRET_KEYS = /password|token|secret|authorization/i;

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SECRET_KEYS.test(key))
        .map(([key, val]) => [key, sanitize(val)]),
    );
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(private readonly dataSource: DataSource) {}

  async record(params: {
    userId: string;
    action: string;
    tableName: string;
    recordId: string;
    oldValues?: Record<string, unknown> | null;
    newValues?: Record<string, unknown> | null;
    manager?: EntityManager;
  }): Promise<void> {
    const manager = params.manager ?? this.dataSource.manager;
    await manager.query(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        params.userId,
        params.action,
        params.tableName,
        params.recordId,
        params.oldValues ? JSON.stringify(sanitize(params.oldValues)) : null,
        params.newValues ? JSON.stringify(sanitize(params.newValues)) : null,
      ],
    );
  }
}
