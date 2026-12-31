/**
 * @file Unit tests for the Reception rules: stages, payment wording, credit left, drawer
 * differences, the handover helpers and payment entry.
 */
import { describe, expect, it } from 'vitest';
import { formatMoney, scaled } from '../../../api/decimal';
import {
  ORDER_TABS,
  cashDifference,
  creditLeft,
  customerLabel,
  differenceText,
  handoverPhase,
  handoverRole,
  isOpenAtReception,
  isReadyToPush,
  itemsText,
  normalizeName,
  openingFloat,
  orderLog,
  orderStage,
  paymentText,
  submittedCount,
  toRecord,
} from '../reception/model';
import { readTenders } from '../reception/PaymentForm';
import { order, paidOrder, payment, shift, submittedShift } from './reception-fixtures';

const money = (amount: string) => formatMoney(amount, 'NGN');

describe('order stage and payment wording', () => {
  it.each([
    ['PENDING_SETTLEMENT', 'Awaiting payment'],
    ['PAID_PENDING_DISPATCH', 'Ready to send'],
    ['CREDIT_APPROVED_PENDING_DISPATCH', 'Ready to send'],
    ['PUSHED', 'In Dispatch'],
    ['FULFILLED', 'Fulfilled'],
    ['CANCELLED', 'Cancelled'],
  ] as const)('reads %s as "%s", and the tab of that name lists it', (status, stage) => {
    expect(orderStage(order({ status }))).toBe(stage);
    expect(ORDER_TABS.find((tab) => tab.label === stage)?.status).toContain(status);
  });

  it('says how an order was paid in one phrase', () => {
    expect(paymentText(order(), money)).toBe('Unpaid');
    expect(paymentText(order({ paidAmount: '1000.0000', payments: [payment()] }), money)).toBe(
      '₦2,600.00 to pay'
    );
    expect(paymentText(paidOrder(), money)).toBe('Paid');
    expect(
      paymentText(
        order({
          status: 'CREDIT_APPROVED_PENDING_DISPATCH',
          paymentStatus: 'CREDIT_OUTSTANDING',
          paidAmount: '3600.0000',
          payments: [payment({ tenderType: 'DEBT', amount: '3600.0000' })],
        }),
        money
      )
    ).toBe('₦3,600.00 on credit');
    expect(paymentText(order({ status: 'CANCELLED' }), money)).toBe('Unpaid');
  });

  it('reports what is still to record, never below zero and zero once cancelled', () => {
    expect(toRecord(order())).toBe('3600.0000');
    expect(toRecord(order({ paidAmount: '1000.0000' }))).toBe('2600.0000');
    expect(toRecord(order({ paidAmount: '4000.0000' }))).toBe('0.0000');
    expect(toRecord(paidOrder())).toBe('0.0000');
    expect(toRecord(order({ status: 'CANCELLED' }))).toBe('0.0000');
  });

  it('knows which orders can be sent and which are still open at Reception', () => {
    expect(isReadyToPush(paidOrder())).toBe(true);
    expect(isReadyToPush(order())).toBe(false);
    expect(isReadyToPush(order({ status: 'PUSHED' }))).toBe(false);
    expect(isOpenAtReception(order())).toBe(true);
    expect(isOpenAtReception(order({ status: 'PUSHED' }))).toBe(false);
    expect(isOpenAtReception(order({ status: 'CANCELLED' }))).toBe(false);
  });

  it('names the customer and the items', () => {
    expect(customerLabel(order())).toBe('Walk-in customer');
    expect(customerLabel(order({ customerName: 'Grand Café' }))).toBe('Grand Café');
    expect(itemsText(order())).toBe('3 Family Loaf');
  });

  it('ignores case, accents and surrounding spaces when searching', () => {
    expect(normalizeName('  GRAND Café ')).toBe('grand cafe');
  });
});

describe('credit and drawer arithmetic', () => {
  it('takes debts and unpaid orders already sent off the limit, never below zero', () => {
    const owes = { balance: '20000.0000', unpaidSentOrders: '5000.5000' };
    expect(creditLeft('50000.0000', owes)).toBe('24999.5000');
    expect(creditLeft('10000.0000', owes)).toBe('0.0000');
    expect(creditLeft(null, { balance: '0', unpaidSentOrders: '0' })).toBe('0.0000');
  });

  it('computes and words the difference without floating-point error', () => {
    expect(cashDifference('12500.0000', '12500.0000')).toBe('0.0000');
    expect(cashDifference('12499.9000', '12500.0000')).toBe('-0.1000');
    expect(cashDifference('0.3000', '0.1000')).toBe('0.2000');
    expect(differenceText('-200.0000', money)).toBe('₦200.00 short');
    expect(differenceText('50.0000', money)).toBe('₦50.00 over');
    expect(differenceText('0.0000', money)).toBe('None');
  });
});

describe('payment entry', () => {
  const due = scaled('3600');
  it('turns the ticked ways of paying into tenders', () => {
    expect(readTenders({ CASH: '1000', TRANSFER: '2600' }, ' TRF-9 ', due, money)).toEqual({
      tenders: [
        { tenderType: 'CASH', amount: '1000' },
        { tenderType: 'TRANSFER', amount: '2600', bankReference: 'TRF-9' },
      ],
    });
  });

  it.each([
    ['nothing ticked', {}, { form: 'Choose how they are paying.' }],
    ['a blank amount', { CASH: '' }, { CASH: 'Enter an amount above zero, without commas' }],
    ['a comma', { CASH: '12,5' }, { CASH: 'Enter an amount above zero, without commas' }],
    ['zero', { DEBT: '0' }, { DEBT: 'Enter an amount above zero, without commas' }],
    ['too much', { CASH: '3600.01' }, { form: 'This is ₦0.01 more than is left to pay.' }],
    [
      'a transfer without its reference',
      { TRANSFER: '100' },
      { reference: 'Enter the reference from the bank alert' },
    ],
  ])('refuses %s beside the right field', (_name, tenders, errors) => {
    expect(readTenders(tenders, '', due, money)).toEqual({ errors });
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

describe('order history', () => {
  it('lists the history newest first from what the server recorded', () => {
    const log = orderLog(
      order({
        status: 'PUSHED',
        createdAt: '2026-12-22T07:00:00.000Z',
        payments: [
          payment({
            amount: '3500.0000',
            createdByName: 'Adeola',
            createdAt: '2026-12-22T07:05:00.000Z',
          }),
          payment({
            tenderType: 'TRANSFER',
            amount: '100.0000',
            bankReference: 'TRF-1',
            createdAt: '2026-12-22T07:06:00.000Z',
          }),
        ],
        pushedAt: '2026-12-22T07:10:00.000Z',
        pushedByName: 'Tunde',
        dispatchDepartmentName: 'Bay A',
      }),
      money
    );
    expect(log.map((entry) => entry.text)).toEqual([
      'Sent to Bay A by Tunde',
      'Bank transfer payment of ₦100.00 taken',
      'Cash payment of ₦3,500.00 taken by Adeola',
      'Order taken by Adeola',
    ]);
    expect(log[1]!.detail).toBe('Reference TRF-1');
  });

  it('records credit, returned payments, fulfilment and cancellation', () => {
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
    expect(log.map((entry) => entry.text)).toEqual([
      'Cancelled by Adeola',
      '₦3,600.00 returned (cash)',
      '₦3,600.00 put on credit',
      'Order taken by Adeola',
    ]);
    expect(log[0]!.detail).toBe('Customer left');
    const [latest] = orderLog(
      order({
        status: 'FULFILLED',
        fulfilledAt: '2099-01-01T00:00:00.000Z',
        fulfilledByName: 'Kamal',
      }),
      money
    );
    expect(latest!.text).toBe('Fulfilled by Kamal');
  });
});
