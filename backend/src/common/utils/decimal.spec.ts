import { D, eq, gte, gt, lte, multiply, round2, round3, round4, subtract } from './decimal';

describe('decimal utilities', () => {
  it('rounds half up at the requested precision', () => {
    expect(round2('1.005')).toBe(1.01);
    expect(round3('2.0005')).toBe(2.001);
    expect(round4('0.00005')).toBe(0.0001);
  });

  it('treats nullish values as zero', () => {
    expect(D(null).toNumber()).toBe(0);
    expect(D(undefined).toNumber()).toBe(0);
  });

  it('avoids binary floating point drift', () => {
    expect(multiply('0.1', '0.2').toFixed(2)).toBe('0.02');
    expect(subtract('0.3', '0.1').toFixed(1)).toBe('0.2');
  });

  it('compares values exactly', () => {
    expect(eq('0.3', '0.30')).toBe(true);
    expect(gt('0.3', '0.3000001')).toBe(false);
    expect(gte('2', '2')).toBe(true);
    expect(lte('2', '1.9999')).toBe(false);
  });
});
