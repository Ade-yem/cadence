import type { BillingInterval, SubscriptionStatus } from '@repo/shared';

export const GRACE_PERIOD_DAYS = 7;
export const TRIAL_DAYS = 14;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Converts a decimal naira string (e.g. `"15000.00"`) into an exact integer kobo amount
 * without floating-point arithmetic.
 *
 * @param amount - Non-negative decimal string with at most 2 fractional digits.
 * @returns Exact integer kobo value.
 * @throws {Error} When the input is not a valid non-negative decimal with at most 2 fractional digits.
 */
export function nairaToKobo(amount: string): number {
  const trimmed = amount.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error(`Invalid naira amount: "${amount}"`);
  }
  const [whole, fraction = ''] = trimmed.split('.');
  const paddedFraction = fraction.padEnd(2, '0');
  const kobo = BigInt(whole!) * 100n + BigInt(paddedFraction);
  if (kobo > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Amount exceeds safe integer range: "${amount}"`);
  }
  return Number(kobo);
}

/**
 * Returns the number of days in the given UTC calendar month.
 *
 * @param year - Full UTC year.
 * @param monthIndex - 0-indexed UTC month (0 = January, 11 = December).
 * @returns Days in that month (28–31).
 */
function daysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Advances a timestamp by one calendar month or one calendar year in UTC, clamping
 * to the last day of the target month when the anchor day does not exist.
 *
 * @param start - Starting timestamp.
 * @param interval - Billing interval (`'MONTHLY'` or `'YEARLY'`).
 * @param anchorDay - Optional original billing day-of-month (1–31) to return to when possible.
 * @returns Computed period end timestamp.
 */
export function computePeriodEnd(
  start: Date,
  interval: BillingInterval,
  anchorDay?: number,
): Date {
  const day = anchorDay ?? start.getUTCDate();
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();

  const targetYear = interval === 'YEARLY' ? year + 1 : year;
  const targetMonth = interval === 'YEARLY' ? month : month + 1;
  const normalized = new Date(Date.UTC(targetYear, targetMonth, 1));
  const clampedDay = Math.min(
    day,
    daysInUtcMonth(normalized.getUTCFullYear(), normalized.getUTCMonth()),
  );

  return new Date(
    Date.UTC(
      normalized.getUTCFullYear(),
      normalized.getUTCMonth(),
      clampedDay,
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ),
  );
}

export type RenewalKind =
  | 'first'
  | 'renewal'
  | 'post_restriction'
  | 'from_trial';

export interface RenewalPeriodResult {
  start: Date;
  end: Date;
  anchorDay: number;
}

/**
 * Computes the start and end timestamps for a newly confirmed paid period.
 *
 * @param params - Confirmation context including renewal kind and existing period end.
 * @returns New period start, end, and anchor day-of-month.
 */
export function computeRenewalPeriod(params: {
  now: Date;
  interval: BillingInterval;
  kind: RenewalKind;
  currentPeriodEnd?: Date | null;
  anchorDay?: number | null;
}): RenewalPeriodResult {
  const { now, interval, kind, currentPeriodEnd, anchorDay } = params;
  const useExistingEnd =
    (kind === 'renewal' || kind === 'from_trial') && currentPeriodEnd != null;
  const start = useExistingEnd ? new Date(currentPeriodEnd.getTime()) : new Date(now.getTime());
  const resolvedAnchor = anchorDay ?? start.getUTCDate();
  const end = computePeriodEnd(start, interval, resolvedAnchor);
  return { start, end, anchorDay: resolvedAnchor };
}

/**
 * Converts unused paid time on the current plan into extra whole days (rounded up)
 * on the target upgraded plan using integer arithmetic.
 *
 * @param params - Current period bounds, plan prices in kobo, and target period length in days.
 * @returns Non-negative integer count of extra days to add.
 */
export function computeUpgradeExtraDays(params: {
  now: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  oldPlanPriceKobo: number;
  newPlanPriceKobo: number;
  newPlanPeriodDays: number;
}): number {
  const {
    now,
    currentPeriodStart,
    currentPeriodEnd,
    oldPlanPriceKobo,
    newPlanPriceKobo,
    newPlanPeriodDays,
  } = params;

  if (oldPlanPriceKobo <= 0 || newPlanPriceKobo <= 0 || newPlanPeriodDays <= 0) {
    return 0;
  }

  const totalMs = currentPeriodEnd.getTime() - currentPeriodStart.getTime();
  const remainingMs = currentPeriodEnd.getTime() - now.getTime();
  if (totalMs <= 0 || remainingMs <= 0) {
    return 0;
  }

  const numerator =
    BigInt(Math.round(remainingMs)) *
    BigInt(oldPlanPriceKobo) *
    BigInt(newPlanPeriodDays);
  const denominator = BigInt(Math.round(totalMs)) * BigInt(newPlanPriceKobo);

  // Integer ceiling division: ceil(a / b) = (a + b - 1) / b
  const extraDays = (numerator + denominator - 1n) / denominator;
  return Number(extraDays);
}

export interface EffectiveAccessResult {
  effectiveStatus: SubscriptionStatus;
  isRestricted: boolean;
  gracePeriodEnd: Date;
}

/**
 * Derives the effective subscription status and restriction state from stored dates
 * at request time so that a delayed or failed scheduled job cannot extend access.
 *
 * @param params - Stored subscription status, dates, cancellation flag, and current timestamp.
 * @returns Effective status, whether mutations are restricted, and computed grace period end.
 */
export function deriveEffectiveSubscriptionAccess(params: {
  status: SubscriptionStatus;
  currentPeriodEnd: Date;
  gracePeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  now: Date;
}): EffectiveAccessResult {
  const { status, currentPeriodEnd, gracePeriodEnd, cancelAtPeriodEnd, now } =
    params;

  const resolvedGraceEnd =
    gracePeriodEnd ??
    new Date(currentPeriodEnd.getTime() + GRACE_PERIOD_DAYS * MS_PER_DAY);

  if (status === 'SUSPENDED') {
    return {
      effectiveStatus: 'SUSPENDED',
      isRestricted: true,
      gracePeriodEnd: resolvedGraceEnd,
    };
  }

  if (now.getTime() > currentPeriodEnd.getTime()) {
    if (cancelAtPeriodEnd) {
      return {
        effectiveStatus: 'SUSPENDED',
        isRestricted: true,
        gracePeriodEnd: currentPeriodEnd,
      };
    }
    if (now.getTime() > resolvedGraceEnd.getTime()) {
      return {
        effectiveStatus: 'SUSPENDED',
        isRestricted: true,
        gracePeriodEnd: resolvedGraceEnd,
      };
    }
    return {
      effectiveStatus: 'PAST_DUE',
      isRestricted: false,
      gracePeriodEnd: resolvedGraceEnd,
    };
  }

  return {
    effectiveStatus: status,
    isRestricted: false,
    gracePeriodEnd: resolvedGraceEnd,
  };
}
