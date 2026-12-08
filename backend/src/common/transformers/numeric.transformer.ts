import { ValueTransformer } from 'typeorm';

export const numericTransformer: ValueTransformer = {
  to: (value?: number | string | null) => (value === undefined ? null : value),
  from: (value?: string | null) =>
    value === null || value === undefined ? null : Number(value),
};
