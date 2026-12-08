import { SelectQueryBuilder } from 'typeorm';

export function applySearch(
  qb: SelectQueryBuilder<any>,
  term: string | undefined,
  columns: string[],
): void {
  if (!term?.trim() || columns.length === 0) return;
  const value = `%${term.trim()}%`;
  qb.andWhere(
    `(${columns.map((c, i) => `${c} ILIKE :search${i}`).join(' OR ')})`,
    Object.fromEntries(columns.map((_c, i) => [`search${i}`, value])),
  );
}

export function applyDateRange(
  qb: SelectQueryBuilder<any>,
  column: string,
  from?: string,
  to?: string,
): void {
  if (from) qb.andWhere(`${column} >= :fromDate`, { fromDate: `${from}T00:00:00.000Z` });
  if (to) qb.andWhere(`${column} < (:toDate::date + 1)`, { toDate: to });
}
