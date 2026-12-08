import Decimal from 'decimal.js';

export interface FefoBatch {
  id: string;
  quantity: number | string;
  expiryDate: string | null;
  createdAt?: string | Date;
  batchNumber?: string | null;
}

export interface FefoAllocation {
  batchId: string;
  quantity: number;
  expiryDate: string | null;
  batchNumber?: string | null;
}

export class InsufficientStockError extends Error {
  constructor(
    public readonly required: number,
    public readonly available: number,
  ) {
    super(`Insufficient eligible stock: required ${required}, available ${available}`);
  }
}

export interface FefoOptions {
  allowUnknownExpiry: boolean;
  today?: string;
}

function dateOnly(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
}

export function allocateFefo(
  batches: FefoBatch[],
  requiredQuantity: number | string,
  options: FefoOptions,
): FefoAllocation[] {
  const required = new Decimal(requiredQuantity);
  if (!required.gt(0)) throw new Error('Required quantity must be positive');
  const today = options.today ?? new Date().toISOString().slice(0, 10);

  const eligible = batches
    .filter((batch) => new Decimal(batch.quantity).gt(0))
    .filter((batch) => {
      if (!batch.expiryDate) return options.allowUnknownExpiry;
      return dateOnly(batch.expiryDate) >= today;
    })
    .sort((a, b) => {
      if (!a.expiryDate && !b.expiryDate) {
        return new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();
      }
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      const byExpiry = dateOnly(a.expiryDate).localeCompare(dateOnly(b.expiryDate));
      if (byExpiry !== 0) return byExpiry;
      return new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();
    });

  const available = eligible.reduce((sum, b) => sum.plus(new Decimal(b.quantity)), new Decimal(0));
  if (available.lt(required)) {
    throw new InsufficientStockError(required.toNumber(), available.toNumber());
  }

  let remaining = required;
  const allocations: FefoAllocation[] = [];
  for (const batch of eligible) {
    if (remaining.lte(0)) break;
    const batchQty = new Decimal(batch.quantity);
    const take = Decimal.min(batchQty, remaining);
    allocations.push({
      batchId: batch.id,
      quantity: take.toNumber(),
      expiryDate: batch.expiryDate,
      batchNumber: batch.batchNumber ?? null,
    });
    remaining = remaining.minus(take);
  }
  return allocations;
}
