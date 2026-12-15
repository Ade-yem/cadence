import { UnprocessableEntityException } from '@nestjs/common';
import {
  ERROR_CODES,
  type OrderStatus,
  type PaymentStatus,
  type TenderType,
} from '@repo/shared';

export interface Settlement {
  paymentStatus: PaymentStatus;
  status: Extract<
    OrderStatus,
    | 'PENDING_SETTLEMENT'
    | 'PAID_PENDING_DISPATCH'
    | 'CREDIT_APPROVED_PENDING_DISPATCH'
  >;
  /** All tenders, debt included. Only cash and transfer are money received. */
  tendered: bigint;
  debt: bigint;
}

/**
 * @description Derives an unpushed order's payment and order status from its net tenders.
 * @throws {UnprocessableEntityException} `TENDER_EXCEEDS_TOTAL`.
 */
export function settleOrder(
  total: bigint,
  tenders: { tenderType: TenderType; amount: bigint }[],
): Settlement {
  const tendered = tenders.reduce((sum, t) => sum + t.amount, 0n);
  const debt = tenders.reduce(
    (sum, t) => (t.tenderType === 'DEBT' ? sum + t.amount : sum),
    0n,
  );
  if (tendered > total)
    throw new UnprocessableEntityException({
      code: ERROR_CODES.TENDER_EXCEEDS_TOTAL,
      message: 'The payments add up to more than the order total.',
    });
  if (tendered < total)
    return {
      paymentStatus: tendered === 0n ? 'UNPAID' : 'PARTIALLY_PAID',
      status: 'PENDING_SETTLEMENT',
      tendered,
      debt,
    };
  return debt > 0n
    ? {
        paymentStatus: 'CREDIT_OUTSTANDING',
        status: 'CREDIT_APPROVED_PENDING_DISPATCH',
        tendered,
        debt,
      }
    : {
        paymentStatus: 'PAID',
        status: 'PAID_PENDING_DISPATCH',
        tendered,
        debt,
      };
}
