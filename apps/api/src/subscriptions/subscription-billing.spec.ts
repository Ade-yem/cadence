import { describe, expect, it } from 'vitest';
import {
  GRACE_PERIOD_DAYS,
  TRIAL_DAYS,
  computePeriodEnd,
  computeRenewalPeriod,
  computeUpgradeExtraDays,
  deriveEffectiveSubscriptionAccess,
  nairaToKobo,
} from './subscription-billing.js';

describe('nairaToKobo (CPSUB-NF-04)', () => {
  it('converts integer and decimal naira strings without floating-point errors', () => {
    expect(nairaToKobo('15000')).toBe(1500000);
    expect(nairaToKobo('15000.00')).toBe(1500000);
    expect(nairaToKobo('19.99')).toBe(1999);
    expect(nairaToKobo('0.01')).toBe(1);
    expect(nairaToKobo('100.1')).toBe(10010);
    expect(nairaToKobo('19999.95')).toBe(1999995);
  });

  it('rejects invalid or negative amounts', () => {
    expect(() => nairaToKobo('-10')).toThrow();
    expect(() => nairaToKobo('10.123')).toThrow();
    expect(() => nairaToKobo('abc')).toThrow();
  });
});

describe('computePeriodEnd (CPSUB-03.1, CPSUB-03.2)', () => {
  it('adds one calendar month normally', () => {
    const start = new Date('2026-03-15T10:00:00.000Z');
    expect(computePeriodEnd(start, 'MONTHLY').toISOString()).toBe(
      '2026-04-15T10:00:00.000Z',
    );
  });

  it('clamps to the last day of the target month and preserves anchor day later', () => {
    const jan31 = new Date('2026-01-31T08:00:00.000Z');
    const feb = computePeriodEnd(jan31, 'MONTHLY', 31);
    expect(feb.toISOString()).toBe('2026-02-28T08:00:00.000Z');

    const mar = computePeriodEnd(feb, 'MONTHLY', 31);
    expect(mar.toISOString()).toBe('2026-03-31T08:00:00.000Z');

    const apr = computePeriodEnd(mar, 'MONTHLY', 31);
    expect(apr.toISOString()).toBe('2026-04-30T08:00:00.000Z');

    const may = computePeriodEnd(apr, 'MONTHLY', 31);
    expect(may.toISOString()).toBe('2026-05-31T08:00:00.000Z');
  });

  it('handles leap year February 29', () => {
    const jan31 = new Date('2024-01-31T12:00:00.000Z');
    expect(computePeriodEnd(jan31, 'MONTHLY', 31).toISOString()).toBe(
      '2024-02-29T12:00:00.000Z',
    );
  });

  it('adds one calendar year and clamps Feb 29 to Feb 28 in non-leap year', () => {
    const leap = new Date('2024-02-29T00:00:00.000Z');
    expect(computePeriodEnd(leap, 'YEARLY', 29).toISOString()).toBe(
      '2025-02-28T00:00:00.000Z',
    );
  });
});

describe('computeRenewalPeriod (CPSUB-03.1, 03.3, 03.4, 03.5)', () => {
  const now = new Date('2026-06-10T12:00:00.000Z');

  it('starts from confirmation time for a first payment', () => {
    const result = computeRenewalPeriod({
      now,
      interval: 'MONTHLY',
      kind: 'first',
    });
    expect(result.start.toISOString()).toBe('2026-06-10T12:00:00.000Z');
    expect(result.end.toISOString()).toBe('2026-07-10T12:00:00.000Z');
    expect(result.anchorDay).toBe(10);
  });

  it('starts from old due date when renewing before due date or in grace period', () => {
    const oldDue = new Date('2026-06-20T12:00:00.000Z');
    const result = computeRenewalPeriod({
      now,
      interval: 'MONTHLY',
      kind: 'renewal',
      currentPeriodEnd: oldDue,
      anchorDay: 20,
    });
    expect(result.start.toISOString()).toBe('2026-06-20T12:00:00.000Z');
    expect(result.end.toISOString()).toBe('2026-07-20T12:00:00.000Z');
  });

  it('starts from confirmation time after restriction', () => {
    const oldDue = new Date('2026-05-01T12:00:00.000Z');
    const result = computeRenewalPeriod({
      now,
      interval: 'MONTHLY',
      kind: 'post_restriction',
      currentPeriodEnd: oldDue,
    });
    expect(result.start.toISOString()).toBe('2026-06-10T12:00:00.000Z');
    expect(result.end.toISOString()).toBe('2026-07-10T12:00:00.000Z');
  });

  it('starts paid period at trial end when paying during a trial', () => {
    const trialEnd = new Date('2026-06-18T12:00:00.000Z');
    const result = computeRenewalPeriod({
      now,
      interval: 'MONTHLY',
      kind: 'from_trial',
      currentPeriodEnd: trialEnd,
    });
    expect(result.start.toISOString()).toBe('2026-06-18T12:00:00.000Z');
    expect(result.end.toISOString()).toBe('2026-07-18T12:00:00.000Z');
  });
});

describe('computeUpgradeExtraDays (CPSUB-07.2)', () => {
  it('converts unused paid time to extra days on the new plan, rounded up', () => {
    const now = new Date('2026-06-16T00:00:00.000Z');
    const start = new Date('2026-06-01T00:00:00.000Z');
    const end = new Date('2026-07-01T00:00:00.000Z'); // 30 days total, 15 left
    // Old plan 10,000 NGN -> unused value = 5,000 NGN
    // New plan 20,000 NGN / 30 days -> 7.5 days -> ceil = 8 days
    const extra = computeUpgradeExtraDays({
      now,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      oldPlanPriceKobo: 1_000_000,
      newPlanPriceKobo: 2_000_000,
      newPlanPeriodDays: 30,
    });
    expect(extra).toBe(8);
  });

  it('returns 0 if current period has ended or old plan price is 0', () => {
    const now = new Date('2026-07-05T00:00:00.000Z');
    const start = new Date('2026-06-01T00:00:00.000Z');
    const end = new Date('2026-07-01T00:00:00.000Z');
    expect(
      computeUpgradeExtraDays({
        now,
        currentPeriodStart: start,
        currentPeriodEnd: end,
        oldPlanPriceKobo: 1_000_000,
        newPlanPriceKobo: 2_000_000,
        newPlanPeriodDays: 30,
      }),
    ).toBe(0);
  });
});

describe('deriveEffectiveSubscriptionAccess (CPSUB-05.1, 05.2, 05.6, 08.2)', () => {
  const due = new Date('2026-06-10T00:00:00.000Z');
  const graceEnd = new Date(
    due.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
  );

  it('exposes constants for 7-day grace and 14-day trial', () => {
    expect(GRACE_PERIOD_DAYS).toBe(7);
    expect(TRIAL_DAYS).toBe(14);
  });

  it('grants full access before due date', () => {
    const access = deriveEffectiveSubscriptionAccess({
      status: 'ACTIVE',
      currentPeriodEnd: due,
      gracePeriodEnd: null,
      cancelAtPeriodEnd: false,
      now: new Date('2026-06-09T23:59:59.000Z'),
    });
    expect(access.effectiveStatus).toBe('ACTIVE');
    expect(access.isRestricted).toBe(false);
  });

  it('marks past due with full access during 7-day grace period', () => {
    const access = deriveEffectiveSubscriptionAccess({
      status: 'ACTIVE',
      currentPeriodEnd: due,
      gracePeriodEnd: null,
      cancelAtPeriodEnd: false,
      now: new Date('2026-06-12T00:00:00.000Z'),
    });
    expect(access.effectiveStatus).toBe('PAST_DUE');
    expect(access.isRestricted).toBe(false);
    expect(access.gracePeriodEnd.toISOString()).toBe(graceEnd.toISOString());
  });

  it('restricts access immediately after grace period even if cron did not run', () => {
    const access = deriveEffectiveSubscriptionAccess({
      status: 'ACTIVE',
      currentPeriodEnd: due,
      gracePeriodEnd: null,
      cancelAtPeriodEnd: false,
      now: new Date('2026-06-17T00:00:01.000Z'),
    });
    expect(access.effectiveStatus).toBe('SUSPENDED');
    expect(access.isRestricted).toBe(true);
  });

  it('restricts a cancelled subscription at due date with no grace period', () => {
    const access = deriveEffectiveSubscriptionAccess({
      status: 'ACTIVE',
      currentPeriodEnd: due,
      gracePeriodEnd: null,
      cancelAtPeriodEnd: true,
      now: new Date('2026-06-10T00:00:01.000Z'),
    });
    expect(access.effectiveStatus).toBe('SUSPENDED');
    expect(access.isRestricted).toBe(true);
  });

  it('keeps an already suspended subscription restricted', () => {
    const access = deriveEffectiveSubscriptionAccess({
      status: 'SUSPENDED',
      currentPeriodEnd: due,
      gracePeriodEnd: graceEnd,
      cancelAtPeriodEnd: false,
      now: new Date('2026-06-01T00:00:00.000Z'),
    });
    expect(access.effectiveStatus).toBe('SUSPENDED');
    expect(access.isRestricted).toBe(true);
  });
});
