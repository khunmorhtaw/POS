import Decimal from 'decimal.js';

export type NumericInput = number | string | Decimal;
export type NullableNumericInput = NumericInput | null | undefined;

export const D = (value: NullableNumericInput) => new Decimal(value ?? 0);

export const round2 = (value: NumericInput) => D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
export const round3 = (value: NumericInput) => D(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();
export const round4 = (value: NumericInput) => D(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();

export const multiply = (a: NumericInput, b: NumericInput) => D(a).mul(b);
export const add = (a: NumericInput, b: NumericInput) => D(a).plus(b);
export const subtract = (a: NumericInput, b: NumericInput) => D(a).minus(b);
export const gte = (a: NumericInput, b: NumericInput) => D(a).gte(b);
export const gt = (a: NumericInput, b: NumericInput) => D(a).gt(b);
export const lte = (a: NumericInput, b: NumericInput) => D(a).lte(b);
export const eq = (a: NumericInput, b: NumericInput) => D(a).eq(b);
export const isPositive = (a: NumericInput) => D(a).gt(0);
