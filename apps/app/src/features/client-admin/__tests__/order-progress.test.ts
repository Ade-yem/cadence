/**
 * @file TEST-MOD-PRG-001..009: where an order is and how it was paid.
 */
import { describe, expect, it } from 'vitest';
import { deriveOrderProgress, type OrderDto } from '@repo/shared';

const tender = (
  tenderType: 'CASH' | 'TRANSFER' | 'DEBT',
  amount: string,
  patch: Partial<OrderDto['payments'][number]> = {}
): OrderDto['payments'][number] => ({
  id: `${tenderType}-${amount}-${patch.reversesPaymentId ?? 'x'}`,
  tenderType,
  amount,
  bankReference: tenderType === 'TRANSFER' ? 'FT-1' : null,
  reversesPaymentId: null,
  createdAt: '2026-12-21T15:00:00.000Z',
  ...patch,
});

const order = (patch: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1',
  number: 'ORD-000001',
  branchId: 'b',
  departmentId: 'd',
  customerId: null,
  customerName: null,
  status: 'PAID_PENDING_DISPATCH',
  paymentStatus: 'PAID',
  currency: 'NGN',
  totalAmount: '3600.0000',
  paidAmount: '3600.0000',
  items: [],
  payments: [tender('CASH', '1000.0000'), tender('TRANSFER', '2600.0000')],
  dispatchDepartmentId: null,
  pushedAt: null,
  fulfilledAt: null,
  cancelledAt: null,
  cancelReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-21T14:59:00.000Z',
  ...patch,
});

const done = (o: OrderDto) =>
  deriveOrderProgress(o)
    .steps.filter((s) => s.done)
    .map((s) => s.key);

describe('deriveOrderProgress', () => {
  it('TEST-MOD-PRG-001 an order waiting for payment', () => {
    const p = deriveOrderProgress(
      order({
        status: 'PENDING_SETTLEMENT',
        paymentStatus: 'UNPAID',
        payments: [],
        paidAmount: '0.0000',
      })
    );
    expect(p.stage).toBe('AT_RECEPTION');
    expect(p.headline).toBe('At Reception, waiting for payment');
    expect(p.payment.label).toBe('Unpaid');
    expect(p.payment.outstanding).toBe('3600.0000');
    expect(done(order({ status: 'PENDING_SETTLEMENT', payments: [] }))).toEqual(['CREATED']);
  });

  it('TEST-MOD-PRG-002 paid by cash and transfer, not yet pushed', () => {
    const p = deriveOrderProgress(order());
    expect(p.stage).toBe('AT_RECEPTION');
    expect(p.headline).toBe('At Reception, paid, not yet sent to Dispatch');
    expect(p.payment).toEqual({
      label: 'Paid in full',
      total: '3600.0000',
      received: '3600.0000',
      onCredit: '0.0000',
      outstanding: '0.0000',
    });
    expect(done(order())).toEqual(['CREATED', 'PAID']);
  });

  it('TEST-MOD-PRG-003 approved on credit with only a debt tender', () => {
    const o = order({
      status: 'CREDIT_APPROVED_PENDING_DISPATCH',
      paymentStatus: 'CREDIT_OUTSTANDING',
      paidAmount: '0.0000',
      payments: [tender('DEBT', '3600.0000')],
    });
    const p = deriveOrderProgress(o);
    expect(p.headline).toBe('At Reception, approved on credit, not yet sent to Dispatch');
    expect(p.payment.label).toBe('On credit');
    expect(p.payment.onCredit).toBe('3600.0000');
    expect(p.payment.outstanding).toBe('3600.0000');
    expect(p.steps[1]!.label).toBe('Credit approved');
  });

  it('TEST-MOD-PRG-004 pushed to Dispatch', () => {
    const o = order({ status: 'PUSHED', pushedAt: '2026-12-21T15:05:00.000Z' });
    const p = deriveOrderProgress(o);
    expect(p.stage).toBe('IN_DISPATCH');
    expect(p.headline).toBe('In Dispatch, waiting to be fulfilled');
    expect(done(o)).toEqual(['CREATED', 'PAID', 'PUSHED']);
  });

  it('TEST-MOD-PRG-005 fulfilled, with every step timed', () => {
    const o = order({
      status: 'FULFILLED',
      pushedAt: '2026-12-21T15:05:00.000Z',
      fulfilledAt: '2026-12-21T15:30:00.000Z',
    });
    const p = deriveOrderProgress(o);
    expect(p.stage).toBe('FULFILLED');
    expect(done(o)).toEqual(['CREATED', 'PAID', 'PUSHED', 'FULFILLED']);
    expect(p.steps.every((s) => s.at)).toBe(true);
  });

  it('TEST-MOD-PRG-006 part cash, part debt', () => {
    const o = order({
      status: 'PUSHED',
      pushedAt: '2026-12-21T15:05:00.000Z',
      paymentStatus: 'CREDIT_OUTSTANDING',
      totalAmount: '27000.0000',
      payments: [tender('CASH', '7000.0000'), tender('DEBT', '20000.0000')],
    });
    const { payment } = deriveOrderProgress(o);
    expect(payment.label).toBe('On credit');
    expect(payment.received).toBe('7000.0000');
    expect(payment.onCredit).toBe('20000.0000');
    expect(payment.outstanding).toBe('20000.0000');
  });

  it('TEST-MOD-PRG-007 cancelled: reversals net to zero and the reason shows', () => {
    const cash = tender('CASH', '2400.0000');
    const o = order({
      status: 'CANCELLED',
      paymentStatus: 'UNPAID',
      totalAmount: '2400.0000',
      cancelReason: 'Customer changed their mind',
      payments: [cash, tender('CASH', '-2400.0000', { reversesPaymentId: cash.id })],
    });
    const p = deriveOrderProgress(o);
    expect(p.stage).toBe('CANCELLED');
    expect(p.headline).toBe('Cancelled at Reception: Customer changed their mind');
    expect(p.payment.received).toBe('0.0000');
    expect(p.payment.onCredit).toBe('0.0000');
    expect(p.payment.outstanding).toBe('0.0000');
    expect(p.payment.label).toBe('Payments reversed');
    expect(done(o)).toEqual(['CREATED']);
  });

  it('TEST-MOD-PRG-008 adds decimals exactly', () => {
    const o = order({
      totalAmount: '0.3000',
      payments: [tender('CASH', '0.1000'), tender('TRANSFER', '0.2000')],
    });
    const { payment } = deriveOrderProgress(o);
    expect(payment.received).toBe('0.3000');
    expect(payment.outstanding).toBe('0.0000');
  });

  it('TEST-MOD-PRG-009 part paid leaves an amount outstanding', () => {
    const p = deriveOrderProgress(
      order({
        status: 'PENDING_SETTLEMENT',
        paymentStatus: 'PARTIALLY_PAID',
        payments: [tender('CASH', '1000.0000')],
      })
    );
    expect(p.payment.label).toBe('Part paid');
    expect(p.payment.outstanding).toBe('2600.0000');
  });
});
