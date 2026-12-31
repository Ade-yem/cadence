/**
 * @file Pure Reception rules: how an order reads on screen, what credit is left and what a handover
 * may do. The server works out the drawer; nothing here adds up a shift. Everything here works on the server's exact
 * decimal strings through scaled integers, never floats, so the UI and its tests agree.
 */
import { deriveOrderProgress, type OrderDto, type OrderStatus, type ShiftDto } from '@repo/shared';
import type { Tone } from '@repo/ui/kit';
import { formatQuantity, scaled, unscaled } from '../../../api/decimal';

export const WALK_IN = 'Walk-in customer';

/** What the status column says. */
export type OrderStage =
  'Awaiting payment' | 'Ready to send' | 'In Dispatch' | 'Fulfilled' | 'Cancelled';

/** The order tabs and the server statuses each one covers. */
export const ORDER_TABS: readonly {
  value: string;
  label: string;
  status?: readonly OrderStatus[];
}[] = [
  { value: 'all', label: 'All' },
  { value: 'unpaid', label: 'Awaiting payment', status: ['PENDING_SETTLEMENT'] },
  {
    value: 'ready',
    label: 'Ready to send',
    status: ['PAID_PENDING_DISPATCH', 'CREDIT_APPROVED_PENDING_DISPATCH'],
  },
  { value: 'dispatch', label: 'In Dispatch', status: ['PUSHED'] },
  { value: 'fulfilled', label: 'Fulfilled', status: ['FULFILLED'] },
  { value: 'cancelled', label: 'Cancelled', status: ['CANCELLED'] },
];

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
      return 'In Dispatch';
    case 'PENDING_SETTLEMENT':
      return 'Awaiting payment';
    default:
      return 'Ready to send';
  }
}

export const stageTone = (order: OrderDto): Tone =>
  (
    ({
      'Awaiting payment': 'waiting',
      'Ready to send': 'waiting',
      'In Dispatch': 'neutral',
      Fulfilled: 'done',
      Cancelled: 'problem',
    }) as const
  )[orderStage(order)];

/**
 * @description How an order was paid, in one phrase: `Paid`, `Unpaid`, `₦40,000.00 on credit` or
 * `₦500.00 to pay`.
 */
export function paymentText(order: OrderDto, format: (amount: string) => string): string {
  const { onCredit, received } = deriveOrderProgress(order).payment;
  if (order.status === 'CANCELLED') return order.payments.length ? 'Returned' : 'Unpaid';
  const left = scaled(toRecord(order));
  if (left > 0n)
    return scaled(received) + scaled(onCredit) > 0n ? `${format(unscaled(left))} to pay` : 'Unpaid';
  return scaled(onCredit) > 0n ? `${format(onCredit)} on credit` : 'Paid';
}

/** @description What has not been paid or put on credit yet, as a decimal string. */
export function toRecord(order: OrderDto): string {
  if (order.status === 'CANCELLED') return '0.0000';
  const left = scaled(order.totalAmount) - scaled(order.paidAmount);
  return unscaled(left > 0n ? left : 0n);
}

/** @description `12 Family Loaf, 4 Meat Pie`. */
export const itemsText = (order: OrderDto): string =>
  order.items.map((item) => `${formatQuantity(item.quantity)} ${item.name}`).join(', ');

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

/** @description Credit a customer can still use: the limit less debts and unpaid orders already sent. */
export function creditLeft(
  limit: string | null,
  account: { balance: string; unpaidSentOrders: string }
): string {
  const left = scaled(limit ?? '0') - scaled(account.balance) - scaled(account.unpaidSentOrders);
  return unscaled(left > 0n ? left : 0n);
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

/** @description `₦500.00 short`, `₦50.00 over` or `None`. */
export function differenceText(value: string, format: (amount: string) => string): string {
  const amount = scaled(value);
  if (amount === 0n) return 'None';
  return amount < 0n ? `${format(unscaled(-amount))} short` : `${format(value)} over`;
}

export interface OrderLogEntry {
  text: string;
  detail: string | null;
  at: string;
}

const TENDER_NAME = { CASH: 'Cash', TRANSFER: 'Bank transfer', DEBT: 'On credit' } as const;
export const tenderName = (type: keyof typeof TENDER_NAME): string => TENDER_NAME[type];

/**
 * @description The order's history, newest first, built only from what the server recorded on it.
 * @param order The order from `GET /orders/:id`.
 * @param format Money formatter for the amounts.
 */
export function orderLog(order: OrderDto, format: (amount: string) => string): OrderLogEntry[] {
  const by = (name: string | null | undefined) => (name ? ` by ${name}` : '');
  const entries: OrderLogEntry[] = [
    { text: `Order taken${by(order.createdByName)}`, detail: null, at: order.createdAt },
  ];
  for (const payment of order.payments) {
    const amount = format(payment.amount.replace('-', ''));
    entries.push({
      text: payment.reversesPaymentId
        ? `${amount} returned (${tenderName(payment.tenderType).toLowerCase()})`
        : payment.tenderType === 'DEBT'
          ? `${amount} put on credit${by(payment.createdByName)}`
          : `${tenderName(payment.tenderType)} payment of ${amount} taken${by(payment.createdByName)}`,
      detail: payment.bankReference && `Reference ${payment.bankReference}`,
      at: payment.createdAt,
    });
  }
  if (order.pushedAt)
    entries.push({
      text: `Sent to ${order.dispatchDepartmentName ?? 'Dispatch'}${by(order.pushedByName)}`,
      detail: null,
      at: order.pushedAt,
    });
  if (order.fulfilledAt)
    entries.push({
      text: `Fulfilled${by(order.fulfilledByName)}`,
      detail: null,
      at: order.fulfilledAt,
    });
  if (order.cancelledAt)
    entries.push({
      text: `Cancelled${by(order.cancelledByName)}`,
      detail: order.cancelReason,
      at: order.cancelledAt,
    });
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
