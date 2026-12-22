/**
 * @file Unit tests for the Reception rules: stages, payment labels, filtering, shift totals,
 * expected cash and the handover helpers.
 */
import { describe, expect, it } from 'vitest';
import { formatMoney } from '../../../api/decimal';
import {
  amountDue,
  cashDifference,
  customerLabel,
  expectedDrawerCash,
  filterOrders,
  handoverPhase,
  handoverRole,
  isOpenAtReception,
  isReadyToPush,
  normalizeName,
  openingFloat,
  orderLog,
  orderStage,
  paymentLabel,
  queuedForDispatch,
  shiftTotals,
  signed,
  submittedCount,
  sum,
} from '../reception/model';
import { expense, order, paidOrder, payment, shift, submittedShift } from './reception-fixtures';

const money = (amount: string) => formatMoney(amount, 'NGN');

describe('order stage and payment label', () => {
  it.each([
    ['PENDING_SETTLEMENT', 'Awaiting payment'],
    ['PAID_PENDING_DISPATCH', 'At Reception'],
    ['CREDIT_APPROVED_PENDING_DISPATCH', 'At Reception'],
    ['PUSHED', 'In dispatch'],
    ['FULFILLED', 'Fulfilled'],
    ['CANCELLED', 'Cancelled'],
  ] as const)('reads %s as "%s"', (status, stage) => {
    expect(orderStage(order({ status }))).toBe(stage);
  });

  it('labels payment in the design vocabulary', () => {
    expect(paymentLabel(order())).toBe('Unpaid');
    expect(paymentLabel(order({ paymentStatus: 'PARTIALLY_PAID', payments: [payment()] }))).toBe(
      'Part paid'
    );
    expect(paymentLabel(paidOrder())).toBe('Paid');
    expect(
      paymentLabel(
        order({
          status: 'CREDIT_APPROVED_PENDING_DISPATCH',
          paymentStatus: 'CREDIT_OUTSTANDING',
          payments: [payment({ tenderType: 'DEBT', amount: '3600.0000' })],
        })
      )
    ).toBe('Credit outstanding');
  });

  it('reports what is still due, never below zero and zero once cancelled', () => {
    expect(amountDue(order())).toBe('3600.0000');
    expect(amountDue(order({ payments: [payment({ amount: '1000.0000' })] }))).toBe('2600.0000');
    expect(amountDue(paidOrder())).toBe('0.0000');
    expect(amountDue(order({ status: 'CANCELLED' }))).toBe('0.0000');
  });

  it('knows which orders can be pushed and which are still open at Reception', () => {
    expect(isReadyToPush(paidOrder())).toBe(true);
    expect(isReadyToPush(order())).toBe(false);
    expect(isReadyToPush(order({ status: 'PUSHED' }))).toBe(false);
    expect(isOpenAtReception(order())).toBe(true);
    expect(isOpenAtReception(order({ status: 'PUSHED' }))).toBe(false);
    expect(isOpenAtReception(order({ status: 'CANCELLED' }))).toBe(false);
  });

  it('shows the walk-in label for an order without a customer', () => {
    expect(customerLabel(order())).toBe('Walk-in customer');
    expect(customerLabel(order({ customerName: 'Grand Café' }))).toBe('Grand Café');
  });
});

describe('searching and filtering orders', () => {
  const orders = [
    order({ id: '1', number: 'ORD-000001', customerName: 'Grand Café' }),
    paidOrder({ id: '2', number: 'ORD-000002' }),
    order({ id: '3', number: 'ORD-000003', status: 'PUSHED' }),
    order({ id: '4', number: 'ORD-000004', status: 'FULFILLED', customerName: 'Maple Kitchen' }),
  ];

  it('ignores case, accents and surrounding spaces', () => {
    expect(normalizeName('  GRAND Café ')).toBe('grand cafe');
  });

  it('filters by stage, with Awaiting dispatch meaning the paid orders still at Reception', () => {
    expect(filterOrders(orders, 'All orders', '')).toHaveLength(4);
    expect(filterOrders(orders, 'Awaiting payment', '').map((o) => o.id)).toEqual(['1']);
    expect(filterOrders(orders, 'Awaiting dispatch', '').map((o) => o.id)).toEqual(['2']);
    expect(filterOrders(orders, 'In dispatch', '').map((o) => o.id)).toEqual(['3']);
    expect(filterOrders(orders, 'Fulfilled', '').map((o) => o.id)).toEqual(['4']);
  });

  it('searches the order number and the customer name together with the filter', () => {
    expect(filterOrders(orders, 'All orders', 'grand cafe').map((o) => o.id)).toEqual(['1']);
    expect(filterOrders(orders, 'All orders', '000003').map((o) => o.id)).toEqual(['3']);
    expect(filterOrders(orders, 'In dispatch', 'grand')).toEqual([]);
    expect(filterOrders(orders, 'All orders', 'walk-in').map((o) => o.id)).toEqual(['2', '3']);
  });

  it('queues only the orders waiting for the push', () => {
    expect(queuedForDispatch(orders).map((o) => o.id)).toEqual(['2']);
  });
});

describe('shift totals and the expected drawer', () => {
  const since = '2026-12-22T06:00:00.000Z';
  const orders = [
    order({
      payments: [
        payment({ tenderType: 'CASH', amount: '4000.0000', createdAt: '2026-12-22T07:00:00.000Z' }),
        payment({
          tenderType: 'TRANSFER',
          amount: '1000.5000',
          createdAt: '2026-12-22T07:30:00.000Z',
        }),
        payment({ tenderType: 'DEBT', amount: '600.0000', createdAt: '2026-12-22T08:00:00.000Z' }),
        // Before the shift opened: belongs to the previous shift.
        payment({ tenderType: 'CASH', amount: '9999.0000', createdAt: '2026-12-21T20:00:00.000Z' }),
      ],
    }),
    order({
      id: 'o2',
      payments: [
        payment({ tenderType: 'CASH', amount: '1000.0000', createdAt: '2026-12-22T09:00:00.000Z' }),
        // A reversal subtracts.
        payment({
          tenderType: 'CASH',
          amount: '-1000.0000',
          reversesPaymentId: 'x',
          createdAt: '2026-12-22T09:10:00.000Z',
        }),
      ],
    }),
  ];

  it('adds cash, transfers and credit exactly, from this shift only, netting reversals', () => {
    const totals = shiftTotals(orders, [], since);
    expect(totals).toMatchObject({ cash: '4000.0000', transfers: '1000.5000', credit: '600.0000' });
  });

  it('deducts only approved outflows and keeps pending ones apart', () => {
    const totals = shiftTotals(
      [],
      [
        expense({ amount: '1500.0000', status: 'APPROVED' }),
        expense({ id: 'e2', amount: '700.0000', status: 'PENDING_APPROVAL' }),
        expense({ id: 'e3', amount: '300.0000', status: 'REJECTED' }),
        expense({
          id: 'e4',
          amount: '5000.0000',
          status: 'APPROVED',
          createdAt: '2026-12-21T09:00:00.000Z',
        }),
      ],
      since
    );
    expect(totals.cashOutflow).toBe('1500.0000');
    expect(totals.pendingOutflow).toBe('700.0000');
  });

  it('expects float + cash received − outflows in the drawer', () => {
    const totals = shiftTotals(orders, [expense({ amount: '1500.0000' })], since);
    expect(expectedDrawerCash('10000.0000', totals)).toBe('12500.0000');
  });

  it('computes the signed difference without floating-point error', () => {
    expect(cashDifference('12500.0000', '12500.0000')).toBe('0.0000');
    expect(cashDifference('12499.9000', '12500.0000')).toBe('-0.1000');
    expect(cashDifference('0.3000', '0.1000')).toBe('0.2000');
    expect(signed('-200.0000', money)).toBe('−₦200.00');
    expect(signed('50.0000', money)).toBe('+₦50.00');
    expect(signed('0.0000', money)).toBe('₦0.00');
  });

  it('sums decimal strings exactly', () => {
    expect(sum(['0.1000', '0.2000'])).toBe('0.3000');
    expect(sum([])).toBe('0.0000');
  });
});

describe('handover helpers', () => {
  it('maps the shift status to the handover phase', () => {
    expect(handoverPhase(shift())).toBe('open');
    expect(handoverPhase(shift({ status: 'DRAFT_HANDOVER' }))).toBe('open');
    expect(handoverPhase(submittedShift())).toBe('awaiting-incoming');
    expect(handoverPhase(shift({ status: 'DISPUTED' }))).toBe('needs-review');
    expect(handoverPhase(shift({ status: 'SEALED' }))).toBe('closed');
  });

  it('reads the opening float and the latest submitted count', () => {
    expect(openingFloat(shift())).toBe('10000.0000');
    expect(openingFloat(shift({ counts: [] }))).toBe('0.0000');
    expect(submittedCount(shift())).toBeNull();
    expect(submittedCount(submittedShift())).toBe('13600.0000');
  });

  it('treats the person who opened the shift as outgoing, whatever the casing', () => {
    expect(handoverRole(shift(), 'sam staff')).toBe('outgoing');
    expect(handoverRole(shift(), 'Tunde Ajayi')).toBe('incoming');
  });

  it('prefers the membership id: the submitter is outgoing even if someone else opened the shift', () => {
    expect(handoverRole(shift(), 'Anyone', 'm1')).toBe('outgoing');
    expect(handoverRole(shift(), 'Sam Staff', 'm2')).toBe('incoming');
    // Tunde opened the shift but Adeola (m2) submitted the handover.
    const handedOver = submittedShift({
      openedByMembershipId: 'm1',
      signatures: [{ ...submittedShift().signatures[0]!, membershipId: 'm2' }],
    });
    expect(handoverRole(handedOver, 'Tunde', 'm2')).toBe('outgoing');
    expect(handoverRole(handedOver, 'Tunde', 'm1')).toBe('incoming');
  });
});

describe('order log', () => {
  it('lists the order history newest first from what the server recorded', () => {
    const log = orderLog(
      order({
        status: 'PUSHED',
        createdAt: '2026-12-22T07:00:00.000Z',
        payments: [
          payment({ amount: '3600.0000', createdAt: '2026-12-22T07:05:00.000Z' }),
          payment({
            tenderType: 'TRANSFER',
            amount: '100.0000',
            bankReference: 'TRF-1',
            createdAt: '2026-12-22T07:06:00.000Z',
          }),
        ],
        pushedAt: '2026-12-22T07:10:00.000Z',
        pushedByName: 'Adeola',
        dispatchDepartmentName: 'Dispatch',
      }),
      money
    );
    expect(log.map((entry) => entry.action)).toEqual([
      'Sent to Dispatch',
      'Payment recorded',
      'Payment recorded',
      'Order taken',
    ]);
    expect(log[0]).toMatchObject({ actor: 'Adeola', detail: 'Dispatch' });
    expect(log[1]!.detail).toBe('Bank transfer ₦100.00 · TRF-1');
  });

  it('records credit, reversals and cancellation', () => {
    const log = orderLog(
      order({
        status: 'CANCELLED',
        createdAt: '2026-12-22T07:00:00.000Z',
        payments: [
          payment({
            tenderType: 'DEBT',
            amount: '3600.0000',
            createdAt: '2026-12-22T07:01:00.000Z',
          }),
          payment({
            amount: '-3600.0000',
            reversesPaymentId: 'p',
            createdAt: '2026-12-22T07:05:00.000Z',
          }),
        ],
        cancelledAt: '2026-12-22T07:06:00.000Z',
        cancelledByName: 'Adeola',
        cancelReason: 'Customer left',
      }),
      money
    );
    expect(log.map((entry) => entry.action)).toEqual([
      'Order cancelled',
      'Payment reversed',
      'Order credit recorded',
      'Order taken',
    ]);
    expect(log[0]).toMatchObject({ detail: 'Customer left', actor: 'Adeola' });
  });
});
