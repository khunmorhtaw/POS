import { MigrationInterface, QueryRunner } from 'typeorm';

export class AuditRecordIdText1700000000001 implements MigrationInterface {
  name = 'AuditRecordIdText1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE audit_logs ALTER COLUMN record_id TYPE varchar(255) USING record_id::text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE audit_logs ALTER COLUMN record_id TYPE uuid USING record_id::uuid`);
  }
}
