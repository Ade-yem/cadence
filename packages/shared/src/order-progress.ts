/**
 * @file Where an order is (Reception, Dispatch, done or cancelled) and how it was paid. Pure and
 * float-free, so every app and test derives the same answer from the same order.
 */
import type { OrderDto } from './index.js';

export type OrderStage = 'AT_RECEPTION' | 'IN_DISPATCH' | 'FULFILLED' | 'CANCELLED';
export type OrderStepKey = 'CREATED' | 'PAID' | 'PUSHED' | 'FULFILLED';
export type OrderPaymentLabel =
  'Paid in full' | 'Part paid' | 'On credit' | 'Unpaid' | 'Payments reversed';

export interface OrderProgress {
  stage: OrderStage;
  /** One plain sentence: "In Dispatch, waiting to be fulfilled". */
  headline: string;
  steps: { key: OrderStepKey; label: string; done: boolean; at: string | null }[];
  payment: {
    label: OrderPaymentLabel;
    total: string;
    /** Net cash and bank transfer, reversals subtracted. */
    received: string;
    /** Net debt tenders: what the customer owes on credit. */
    onCredit: string;
    /** Still to be paid or collected. Zero once cancelled. */
    outstanding: string;
  };
}

function toScaled(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = value.replace('-', '').split('.');
  const result = BigInt(whole || '0') * 10_000n + BigInt(fraction.padEnd(4, '0').slice(0, 4));
  return negative ? -result : result;
}

function fromScaled(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${absolute / 10_000n}.${(absolute % 10_000n).toString().padStart(4, '0')}`;
}

const HEADLINES: Record<Exclude<OrderStage, 'CANCELLED'>, Record<string, string>> = {
  AT_RECEPTION: {
    PENDING_SETTLEMENT: 'At Reception, waiting for payment',
    PAID_PENDING_DISPATCH: 'At Reception, paid, not yet sent to Dispatch',
    CREDIT_APPROVED_PENDING_DISPATCH: 'At Reception, approved on credit, not yet sent to Dispatch',
  },
  IN_DISPATCH: { PUSHED: 'In Dispatch, waiting to be fulfilled' },
  FULFILLED: { FULFILLED: 'Fulfilled by Dispatch' },
};

/**
 * @description Derives the stage, progress steps and payment summary of an order.
 * @param order - An order as returned by `GET /orders` or `GET /orders/:id`.
 * @returns The stage, a headline, four progress steps and exact payment figures.
 */
export function deriveOrderProgress(order: OrderDto): OrderProgress {
  const cancelled = order.status === 'CANCELLED';
  const stage: OrderStage = cancelled
    ? 'CANCELLED'
    : order.status === 'FULFILLED'
      ? 'FULFILLED'
      : order.status === 'PUSHED'
        ? 'IN_DISPATCH'
        : 'AT_RECEPTION';

  let received = 0n;
  let onCredit = 0n;
  let hadPayments = false;
  let firstPaymentAt: string | null = null;
  for (const payment of order.payments) {
    const amount = toScaled(payment.amount);
    if (payment.tenderType === 'DEBT') onCredit += amount;
    else received += amount;
    if (!payment.reversesPaymentId) {
      hadPayments = true;
      if (!firstPaymentAt || payment.createdAt < firstPaymentAt) firstPaymentAt = payment.createdAt;
    }
  }
  const total = toScaled(order.totalAmount);
  const outstanding = cancelled ? 0n : total - received > 0n ? total - received : 0n;

  const paid =
    order.status === 'PAID_PENDING_DISPATCH' ||
    order.status === 'CREDIT_APPROVED_PENDING_DISPATCH' ||
    order.status === 'PUSHED' ||
    order.status === 'FULFILLED';

  const label: OrderPaymentLabel = cancelled
    ? hadPayments
      ? 'Payments reversed'
      : 'Unpaid'
    : order.paymentStatus === 'PAID'
      ? 'Paid in full'
      : order.paymentStatus === 'CREDIT_OUTSTANDING'
        ? 'On credit'
        : order.paymentStatus === 'PARTIALLY_PAID'
          ? 'Part paid'
          : 'Unpaid';

  const headline = cancelled
    ? order.cancelReason
      ? `Cancelled at Reception: ${order.cancelReason}`
      : 'Cancelled at Reception'
    : (HEADLINES[stage as Exclude<OrderStage, 'CANCELLED'>]![order.status] ?? order.status);

  return {
    stage,
    headline,
    steps: [
      { key: 'CREATED', label: 'Created at Reception', done: true, at: order.createdAt },
      {
        key: 'PAID',
        label: order.status === 'CREDIT_APPROVED_PENDING_DISPATCH' ? 'Credit approved' : 'Paid',
        done: paid,
        at: paid ? firstPaymentAt : null,
      },
      { key: 'PUSHED', label: 'In Dispatch', done: Boolean(order.pushedAt), at: order.pushedAt },
      {
        key: 'FULFILLED',
        label: 'Fulfilled',
        done: Boolean(order.fulfilledAt),
        at: order.fulfilledAt,
      },
    ],
    payment: {
      label,
      total: fromScaled(total),
      received: fromScaled(received),
      onCredit: fromScaled(onCredit),
      outstanding: fromScaled(outstanding),
    },
  };
}
