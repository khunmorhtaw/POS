import { EntityManager } from 'typeorm';

export async function nextDocumentNumber(
  manager: EntityManager,
  prefix: string,
  sequence: string,
  date = new Date(),
): Promise<string> {
  const rows: Array<{ value: string }> = await manager.query(
    `SELECT nextval($1)::text AS value`,
    [sequence],
  );
  const stamp = date.toISOString().slice(0, 10).replace(/-/g, '');
  return `${prefix}-${stamp}-${rows[0].value.padStart(6, '0')}`;
}
