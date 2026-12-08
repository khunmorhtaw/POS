import { BadRequestException } from '@nestjs/common';
import { PaymentMethod } from '../../common/enums';
import { PaymentsService } from './payments.module';

describe('PaymentsService.validate', () => {
  const service = new PaymentsService({} as never);

  it('accepts payments that exactly cover the total', () => {
    expect(
      service.validate(
        [
          { paymentMethod: PaymentMethod.CASH, amount: 5 },
          { paymentMethod: PaymentMethod.CARD, amount: 2.25 },
        ],
        7.25,
      ),
    ).toBe(7.25);
  });

  it('rejects totals that differ by a cent', () => {
    expect(() =>
      service.validate([{ paymentMethod: PaymentMethod.CASH, amount: 7.24 }], 7.25),
    ).toThrow(BadRequestException);
  });

  it('rejects an empty payment list', () => {
    expect(() => service.validate([], 0)).toThrow('At least one payment is required');
  });
});
