/**
 * @file Pure Reception rules: how an order reads on screen, how shift totals and the expected cash
 * drawer are derived, and what a handover may do. Everything here works on the server's exact
 * decimal strings through scaled integers, never floats, so the UI and its tests agree.
 */
import {
  deriveOrderProgress,
  type CashExpenseDto,
  type OrderDto,
  type ShiftDto,
} from '@repo/shared';
import { scaled, unscaled } from '../../../api/decimal';

export const WALK_IN = 'Walk-in customer';

/** What the stage column and the filter chips say. */
export type OrderStage =
  'Awaiting payment' | 'At Reception' | 'In dispatch' | 'Fulfilled' | 'Cancelled';

export const ORDER_FILTERS = [
  'All orders',
  'Awaiting payment',
  'Awaiting dispatch',
  'In dispatch',
  'Fulfilled',
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

export type PaymentLabel = 'Paid' | 'Part paid' | 'Credit outstanding' | 'Unpaid' | 'Reversed';

/** Case, accent and spacing-insensitive form used by every search box. */
export const normalizeName = (name: string): string =>
  name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/** @description Where an order is, in Reception's words. */
export function orderStage(order: OrderDto): OrderStage {
  switch (order.status) {
    case 'CANCELLED':
      return 'Cancelled';
    case 'FULFILLED':
      return 'Fulfilled';
    case 'PUSHED':
      return 'In dispatch';
    case 'PENDING_SETTLEMENT':
      return 'Awaiting payment';
    default:
      return 'At Reception';
  }
}

/** @description Payment state in the mockup's vocabulary, derived from the shared order progress. */
export function paymentLabel(order: OrderDto): PaymentLabel {
  const { label } = deriveOrderProgress(order).payment;
  if (label === 'Paid in full') return 'Paid';
  if (label === 'On credit') return 'Credit outstanding';
  if (label === 'Payments reversed') return 'Reversed';
  return label;
}

/** @description What the customer still has to pay (cash or transfer), as a decimal string. */
export function amountDue(order: OrderDto): string {
  return deriveOrderProgress(order).payment.outstanding;
}

/** @description True when the order has been settled in full or approved on credit and awaits a push. */
export function isReadyToPush(order: OrderDto): boolean {
  return (
    order.status === 'PAID_PENDING_DISPATCH' || order.status === 'CREDIT_APPROVED_PENDING_DISPATCH'
  );
}

/** @description True while the order can still take payments, change hands or be cancelled here. */
export function isOpenAtReception(order: OrderDto): boolean {
  return (
    order.status === 'PENDING_SETTLEMENT' ||
    order.status === 'PAID_PENDING_DISPATCH' ||
    order.status === 'CREDIT_APPROVED_PENDING_DISPATCH'
  );
}

/** @description The customer column: a named account or the walk-in label. */
export const customerLabel = (order: OrderDto): string => order.customerName ?? WALK_IN;

/**
 * @description Filters the order table by stage chip and by a search over the order number and
 * customer name. "Awaiting dispatch" is the stage the queue banner links to.
 */
export function filterOrders(
  orders: readonly OrderDto[],
  filter: OrderFilter,
  query: string
): OrderDto[] {
  const wanted: OrderStage | null =
    filter === 'All orders' ? null : filter === 'Awaiting dispatch' ? 'At Reception' : filter;
  const needle = normalizeName(query);
  return orders.filter((order) => {
    if (wanted && orderStage(order) !== wanted) return false;
    return normalizeName(`${order.number} ${customerLabel(order)}`).includes(needle);
  });
}

/** @description Orders waiting for the explicit "push to Dispatch" step. */
export const queuedForDispatch = (orders: readonly OrderDto[]): OrderDto[] =>
  orders.filter(isReadyToPush);

/** Exact sum of decimal strings. */
export const sum = (values: readonly string[]): string =>
  unscaled(values.reduce((total, value) => total + scaled(value), 0n));

export interface ShiftTotals {
  /** Net cash received (reversals subtracted). */
  cash: string;
  /** Net bank transfers received. */
  transfers: string;
  /** Credit accrued on orders. */
  credit: string;
  /** Approved cash outflows only: those are what leave the drawer. */
  cashOutflow: string;
  /** Outflows still waiting for a manager; shown but not deducted. */
  pendingOutflow: string;
}

/**
 * @description Totals for one shift, derived only from recorded movements. Orders carry no shift
 * link, so a movement belongs to the shift when it was recorded on or after `shift.openedAt`.
 * @param orders Every order loaded for the department.
 * @param outflows Cash outflows (expenses) recorded by the department.
 * @param since ISO time the shift was opened.
 */
export function shiftTotals(
  orders: readonly OrderDto[],
  outflows: readonly CashExpenseDto[],
  since: string
): ShiftTotals {
  const inShift = (at: string) => at >= since;
  let cash = 0n;
  let transfers = 0n;
  let credit = 0n;
  for (const order of orders)
    for (const payment of order.payments) {
      if (!inShift(payment.createdAt)) continue;
      const amount = scaled(payment.amount);
      if (payment.tenderType === 'CASH') cash += amount;
      else if (payment.tenderType === 'TRANSFER') transfers += amount;
      else credit += amount;
    }
  let cashOutflow = 0n;
  let pendingOutflow = 0n;
  for (const outflow of outflows) {
    if (!inShift(outflow.createdAt)) continue;
    if (outflow.status === 'APPROVED') cashOutflow += scaled(outflow.amount);
    else if (outflow.status === 'PENDING_APPROVAL') pendingOutflow += scaled(outflow.amount);
  }
  return {
    cash: unscaled(cash),
    transfers: unscaled(transfers),
    credit: unscaled(credit),
    cashOutflow: unscaled(cashOutflow),
    pendingOutflow: unscaled(pendingOutflow),
  };
}

/** @description Cash that should be in the drawer: float + cash received − approved outflows. */
export function expectedDrawerCash(openingFloat: string, totals: ShiftTotals): string {
  return unscaled(scaled(openingFloat) + scaled(totals.cash) - scaled(totals.cashOutflow));
}

/** @description Counted minus expected, signed. Zero means the drawer balances. */
export function cashDifference(counted: string, expected: string): string {
  return unscaled(scaled(counted) - scaled(expected));
}

/** @description The opening float recorded when the shift was opened. */
export function openingFloat(shift: ShiftDto): string {
  return shift.counts.find((c) => c.phase === 'OPENING' && c.kind === 'CASH')?.counted ?? '0.0000';
}

/** @description The latest closing cash count the outgoing lead submitted, if any. */
export function submittedCount(shift: ShiftDto): string | null {
  const closing = shift.counts.filter((c) => c.phase === 'CLOSING' && c.kind === 'CASH');
  return closing.length ? closing[closing.length - 1]!.counted : null;
}

export type HandoverPhase = 'open' | 'awaiting-incoming' | 'needs-review' | 'closed';

/** @description Which step of the handover the shift is at. */
export function handoverPhase(shift: ShiftDto): HandoverPhase {
  switch (shift.status) {
    case 'AWAITING_INCOMING_SIGNOFF':
      return 'awaiting-incoming';
    case 'DISPUTED':
      return 'needs-review';
    case 'SEALED':
      return 'closed';
    default:
      return 'open';
  }
}

/**
 * @description Whether the viewer is the one who hands this shift over. The submitter is the
 * `OUTGOING` signature's staff member, or whoever opened the shift before a handover exists. When
 * the viewer's membership id is unknown the display name is compared instead, as a hint only:
 * the server still refuses a co-signature from the person who submitted the handover.
 * @param shift The department's current shift.
 * @param displayName The signed-in staff member's display name.
 * @param membershipId The signed-in staff member's membership id, when known.
 */
export function handoverRole(
  shift: ShiftDto,
  displayName: string,
  membershipId: string | null = null
): 'outgoing' | 'incoming' {
  if (membershipId) {
    const outgoing = [...shift.signatures].reverse().find((s) => s.role === 'OUTGOING');
    return (outgoing?.membershipId ?? shift.openedByMembershipId) === membershipId
      ? 'outgoing'
      : 'incoming';
  }
  return normalizeName(shift.openedByName) === normalizeName(displayName) ? 'outgoing' : 'incoming';
}

/** @description Signed money text for a difference: `−₦200`, `+₦50`, or the plain zero. */
export function signed(value: string, format: (amount: string) => string): string {
  const amount = scaled(value);
  if (amount === 0n) return format('0');
  return `${amount < 0n ? '−' : '+'}${format(unscaled(amount < 0n ? -amount : amount))}`;
}

export interface OrderLogEntry {
  action: string;
  detail: string | null;
  actor: string | null;
  at: string;
}

const TENDER_NAME = { CASH: 'Cash', TRANSFER: 'Bank transfer', DEBT: 'Customer credit' } as const;
export const tenderName = (type: keyof typeof TENDER_NAME): string => TENDER_NAME[type];

/**
 * @description The order's history, newest first, built only from what the server recorded on it:
 * creation, each payment or reversal, the push, fulfilment and cancellation. Payments carry no actor.
 * @param order The order from `GET /orders/:id`.
 * @param format Money formatter for the amounts in the details.
 */
export function orderLog(order: OrderDto, format: (amount: string) => string): OrderLogEntry[] {
  const entries: OrderLogEntry[] = [
    {
      action: 'Order taken',
      detail: null,
      actor: order.createdByName ?? null,
      at: order.createdAt,
    },
  ];
  for (const payment of order.payments) {
    const reversal = Boolean(payment.reversesPaymentId);
    entries.push({
      action: reversal
        ? 'Payment reversed'
        : payment.tenderType === 'DEBT'
          ? 'Order credit recorded'
          : 'Payment recorded',
      detail: [`${tenderName(payment.tenderType)} ${format(payment.amount)}`, payment.bankReference]
        .filter(Boolean)
        .join(' · '),
      actor: null,
      at: payment.createdAt,
    });
  }
  if (order.pushedAt)
    entries.push({
      action: 'Sent to Dispatch',
      detail: order.dispatchDepartmentName ?? null,
      actor: order.pushedByName ?? null,
      at: order.pushedAt,
    });
  if (order.fulfilledAt)
    entries.push({
      action: 'Order fulfilled',
      detail: null,
      actor: order.fulfilledByName ?? null,
      at: order.fulfilledAt,
    });
  if (order.cancelledAt)
    entries.push({
      action: 'Order cancelled',
      detail: order.cancelReason,
      actor: order.cancelledByName ?? null,
      at: order.cancelledAt,
    });
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
