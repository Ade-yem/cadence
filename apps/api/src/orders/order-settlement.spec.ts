/** @file TEST-OPW-ORD-002: settlement derived from tenders. */
import { describe, expect, it } from 'vitest';
import { toScaled } from '../ledger/money.js';
import { settleOrder } from './order-settlement.js';

const tenders = (...list: [string, string][]) =>
  list.map(([tenderType, amount]) => ({
    tenderType: tenderType as 'CASH',
    amount: toScaled(amount),
  }));
const total = toScaled('3600');

describe('TEST-OPW-ORD-002 settlement', () => {
  it.each([
    ['nothing paid', tenders(), 'UNPAID', 'PENDING_SETTLEMENT'],
    [
      'cash in full',
      tenders(['CASH', '3600']),
      'PAID',
      'PAID_PENDING_DISPATCH',
    ],
    [
      'split cash and transfer',
      tenders(['CASH', '1000'], ['TRANSFER', '2600']),
      'PAID',
      'PAID_PENDING_DISPATCH',
    ],
    [
      'part cash',
      tenders(['CASH', '1000']),
      'PARTIALLY_PAID',
      'PENDING_SETTLEMENT',
    ],
    [
      'part debt only',
      tenders(['DEBT', '1000']),
      'PARTIALLY_PAID',
      'PENDING_SETTLEMENT',
    ],
    [
      'cash and debt in full',
      tenders(['CASH', '600'], ['DEBT', '3000']),
      'CREDIT_OUTSTANDING',
      'CREDIT_APPROVED_PENDING_DISPATCH',
    ],
    [
      'all debt',
      tenders(['DEBT', '3600']),
      'CREDIT_OUTSTANDING',
      'CREDIT_APPROVED_PENDING_DISPATCH',
    ],
    [
      'short by the smallest unit',
      tenders(['CASH', '3599.9999']),
      'PARTIALLY_PAID',
      'PENDING_SETTLEMENT',
    ],
  ])('%s', (_name, list, paymentStatus, status) => {
    expect(settleOrder(total, list)).toMatchObject({ paymentStatus, status });
  });

  it('reports what was paid and what is debt', () => {
    expect(
      settleOrder(total, tenders(['CASH', '600'], ['DEBT', '3000'])),
    ).toMatchObject({
      tendered: total,
      debt: toScaled('3000'),
    });
  });

  it('refuses tenders above the total, even by the smallest unit', () => {
    expect(() => settleOrder(total, tenders(['CASH', '3600.0001']))).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'TENDER_EXCEEDS_TOTAL' }),
      }),
    );
  });
});
