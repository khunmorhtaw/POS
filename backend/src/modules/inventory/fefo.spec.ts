import { allocateFefo, FefoBatch, InsufficientStockError } from './fefo';

const batch = (overrides: Partial<FefoBatch> & Pick<FefoBatch, 'id'>): FefoBatch => ({
  quantity: 10,
  expiryDate: '2027-01-01',
  createdAt: '2026-01-01T00:00:00.000Z',
  batchNumber: overrides.id,
  ...overrides,
});

describe('allocateFefo', () => {
  it('allocates earliest expiry first and splits across batches', () => {
    const batches = [
      batch({ id: 'later', expiryDate: '2027-06-01', quantity: 20 }),
      batch({ id: 'sooner', expiryDate: '2026-12-01', quantity: 5 }),
    ];

    const result = allocateFefo(batches, 8, { allowUnknownExpiry: false, today: '2026-10-30' });

    expect(result).toEqual([
      { batchId: 'sooner', quantity: 5, expiryDate: '2026-12-01', batchNumber: 'sooner' },
      { batchId: 'later', quantity: 3, expiryDate: '2027-06-01', batchNumber: 'later' },
    ]);
  });

  it('uses createdAt as tie breaker for equal expiry dates', () => {
    const batches = [
      batch({ id: 'newer', expiryDate: '2026-12-01', createdAt: '2026-05-01T00:00:00.000Z' }),
      batch({ id: 'older', expiryDate: '2026-12-01', createdAt: '2026-01-01T00:00:00.000Z' }),
    ];

    expect(allocateFefo(batches, 1, { allowUnknownExpiry: false, today: '2026-10-30' })[0].batchId).toBe(
      'older',
    );
  });

  it('excludes expired and depleted batches', () => {
    const batches = [
      batch({ id: 'expired', expiryDate: '2026-10-29', quantity: 50 }),
      batch({ id: 'empty', expiryDate: '2027-01-01', quantity: 0 }),
      batch({ id: 'valid', expiryDate: '2026-10-30', quantity: 2 }),
    ];

    const result = allocateFefo(batches, 2, { allowUnknownExpiry: false, today: '2026-10-30' });

    expect(result).toHaveLength(1);
    expect(result[0].batchId).toBe('valid');
  });

  it('excludes unknown expiry by default and includes it when allowed', () => {
    const batches = [batch({ id: 'unknown', expiryDate: null, quantity: 4 })];

    expect(() =>
      allocateFefo(batches, 1, { allowUnknownExpiry: false, today: '2026-10-30' }),
    ).toThrow(InsufficientStockError);

    expect(
      allocateFefo(batches, 1, { allowUnknownExpiry: true, today: '2026-10-30' })[0].batchId,
    ).toBe('unknown');
  });

  it('sorts unknown expiry batches after dated batches using createdAt', () => {
    const batches = [
      batch({ id: 'unknown-new', expiryDate: null, createdAt: '2026-05-01T00:00:00.000Z' }),
      batch({ id: 'unknown-old', expiryDate: null, createdAt: '2026-01-01T00:00:00.000Z' }),
      batch({ id: 'dated', expiryDate: '2027-01-01' }),
    ];

    const result = allocateFefo(batches, 30, { allowUnknownExpiry: true, today: '2026-10-30' });

    expect(result.map((r) => r.batchId)).toEqual(['dated', 'unknown-old', 'unknown-new']);
  });

  it('throws InsufficientStockError with required and available quantities', () => {
    const batches = [batch({ id: 'a', quantity: 3 })];

    try {
      allocateFefo(batches, 5, { allowUnknownExpiry: false, today: '2026-10-30' });
      fail('expected InsufficientStockError');
    } catch (error) {
      expect(error).toBeInstanceOf(InsufficientStockError);
      expect((error as InsufficientStockError).required).toBe(5);
      expect((error as InsufficientStockError).available).toBe(3);
    }
  });

  it('rejects non-positive required quantity', () => {
    expect(() => allocateFefo([batch({ id: 'a' })], 0, { allowUnknownExpiry: false })).toThrow(
      'Required quantity must be positive',
    );
  });

  it('allocates fractional quantities without floating point drift', () => {
    const batches = [batch({ id: 'a', quantity: '0.1' }), batch({ id: 'b', quantity: '0.2' })];

    const result = allocateFefo(batches, '0.3', { allowUnknownExpiry: false, today: '2026-10-30' });

    expect(result.map((r) => r.quantity)).toEqual([0.1, 0.2]);
  });
});
