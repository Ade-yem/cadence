/**
 * @file Unit tests for plain-language activity sentences and relative time labels (ODX-05).
 */

import { describe, expect, it } from 'vitest';
import { describeActivity, formatRelativeTime } from '../activity-copy';
import type { BusinessActivityRecord } from '../../types';

const ctx = { businessName: 'Grand Flourish Bakery' };

function record(
  action: string,
  summary: Record<string, string | number> = {},
  actorName: string | null = 'Ada Obi',
  subjectType = ''
): BusinessActivityRecord {
  return {
    id: 'evt',
    businessId: 'tenant-1',
    action,
    subjectType,
    summary,
    actorName,
    timestamp: '2026-12-07T10:00:00.000Z',
  };
}

describe('describeActivity', () => {
  it('TEST-ODX-FMT-001: describes every known action with and without an actor', () => {
    const cases: Array<[string, Record<string, string | number>, string, string]> = [
      [
        'tenant:onboard',
        { tenantName: 'Grand Flourish Bakery' },
        'Ada Obi set up Grand Flourish Bakery on Cadence',
        'Grand Flourish Bakery was set up on Cadence',
      ],
      [
        'role:create',
        { name: 'Shift Supervisor', code: 'SUP' },
        'Ada Obi created the role “Shift Supervisor”',
        'The role “Shift Supervisor” was created',
      ],
      [
        'role:update',
        { roleCode: 'SUP' },
        'Ada Obi updated the role “SUP”',
        'The role “SUP” was updated',
      ],
      [
        'role:deactivate',
        { roleCode: 'SUP' },
        'Ada Obi deactivated the role “SUP”',
        'The role “SUP” was deactivated',
      ],
      [
        'role:permissions:update',
        { roleKey: 'BAKER', permissionCount: 7 },
        'Ada Obi changed what the “BAKER” role can access (7 permissions)',
        'Access for the “BAKER” role was changed',
      ],
      [
        'role:clone',
        { newRoleName: 'Night Baker' },
        'Ada Obi created the role “Night Baker” from an existing role',
        'The role “Night Baker” was created from an existing role',
      ],
      [
        'catalog:create',
        { name: 'Sourdough Loaf', sku: 'SD-1' },
        'Ada Obi added “Sourdough Loaf” to the product catalogue',
        '“Sourdough Loaf” was added to the product catalogue',
      ],
      [
        'customers:create',
        { displayName: 'Mama Put Kitchen' },
        'Ada Obi added the customer “Mama Put Kitchen”',
        'The customer “Mama Put Kitchen” was added',
      ],
      [
        'suppliers:create',
        { name: 'Golden Penny Flour' },
        'Ada Obi added the supplier “Golden Penny Flour”',
        'The supplier “Golden Penny Flour” was added',
      ],
      [
        'TENANT_SUBSCRIPTION_ACTIVATED',
        {},
        'Ada Obi activated your subscription',
        'Your subscription was activated',
      ],
      [
        'TENANT_SUBSCRIPTION_CANCELLED_PENDING',
        {},
        'Ada Obi cancelled your subscription. It ends at the close of the current period',
        'Your subscription was set to end at the close of the current period',
      ],
    ];
    for (const [action, summary, withActor, withoutActor] of cases) {
      expect(describeActivity(record(action, summary), ctx).sentence).toBe(withActor);
      expect(describeActivity(record(action, summary, null), ctx).sentence).toBe(withoutActor);
    }
  });

  it('TEST-ODX-FMT-002: falls back to the business name for onboarding', () => {
    expect(describeActivity(record('tenant:onboard', {}, null), ctx).sentence).toBe(
      'Grand Flourish Bakery was set up on Cadence'
    );
  });

  it('TEST-ODX-FMT-003: uses a noun form when the quoted value is missing', () => {
    expect(describeActivity(record('role:create'), ctx).sentence).toBe(
      'Ada Obi created a new role'
    );
    expect(
      describeActivity(record('role:permissions:update', { permissionCount: 1 }), ctx).sentence
    ).toBe('Ada Obi changed what a role can access');
  });

  it('TEST-ODX-FMT-004: describes unknown actions through a known subject', () => {
    expect(
      describeActivity(record('supplier:archive', {}, 'Ada Obi', 'supplier'), ctx).sentence
    ).toBe('Ada Obi made a change to a supplier');
    expect(describeActivity(record('supplier:archive', {}, null, 'supplier'), ctx).sentence).toBe(
      'A supplier was changed'
    );
  });

  it('TEST-ODX-FMT-005: has a generic sentence when nothing is recognised', () => {
    expect(describeActivity(record('x:y', {}, null, 'mystery_table'), ctx).sentence).toBe(
      'A change was made to your business settings'
    );
    expect(describeActivity(record('x:y', {}, 'Ada Obi', ''), ctx).sentence).toBe(
      'Ada Obi made a change to your business'
    );
  });

  it('TEST-ODX-FMT-006: never leaks raw keys or identifiers', () => {
    const uuid = 'c5b1e053-b3a8-46c0-8b47-3018077150bc';
    const actions = [
      'role:permissions:update',
      'foo_bar',
      'tenant:onboard',
      'role:create',
      'x:y:z',
      'TENANT_SUBSCRIPTION_ACTIVATED',
      'SOMETHING_NEW',
    ];
    const subjects = ['', 'foo_bar', 'tenant_subscriptions', 'catalog_item', uuid];
    for (const action of actions) {
      for (const subjectType of subjects) {
        for (const actor of ['Ada Obi', null]) {
          const { sentence } = describeActivity(
            record(
              action,
              { name: uuid, roleKey: uuid, tenantName: uuid, roleCode: uuid },
              actor,
              subjectType
            ),
            ctx
          );
          expect(sentence).not.toMatch(/[a-z]+:[a-z]+/i);
          expect(sentence).not.toMatch(/[a-z]+_[a-z]+/i);
          expect(sentence).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
          expect(sentence).not.toContain('System');
        }
      }
    }
  });

  it('TEST-ODX-FMT-007: maps actions to icon categories', () => {
    expect(describeActivity(record('tenant:onboard'), ctx).category).toBe('business');
    expect(describeActivity(record('role:clone'), ctx).category).toBe('roles');
    expect(describeActivity(record('catalog:create'), ctx).category).toBe('catalog');
    expect(describeActivity(record('customers:create'), ctx).category).toBe('people');
    expect(describeActivity(record('suppliers:create'), ctx).category).toBe('people');
    expect(describeActivity(record('TENANT_SUBSCRIPTION_ACTIVATED'), ctx).category).toBe('billing');
    expect(describeActivity(record('x:y', {}, null, 'mystery'), ctx).category).toBe('general');
  });
});

describe('formatRelativeTime', () => {
  const now = new Date(2026, 11, 7, 15, 0, 0);
  const iso = (d: Date) => d.toISOString();

  it('TEST-ODX-TIME-001: produces relative labels with a full local date', () => {
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 14, 59, 30)), now).label).toBe('Just now');
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 14, 59, 0)), now).label).toBe(
      '1 minute ago'
    );
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 14, 55, 0)), now).label).toBe(
      '5 minutes ago'
    );
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 12, 0, 0)), now).label).toBe('3 hours ago');
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 14, 0, 0)), now).label).toBe('1 hour ago');
    expect(formatRelativeTime(iso(new Date(2026, 11, 6, 9, 0, 0)), now).label).toBe('Yesterday');
    expect(formatRelativeTime(iso(new Date(2026, 11, 3, 9, 0, 0)), now).label).toBe('3 Dec');
    expect(formatRelativeTime(iso(new Date(2025, 11, 3, 9, 0, 0)), now).label).toBe('3 Dec 2025');
    expect(formatRelativeTime(iso(new Date(2026, 11, 7, 15, 5, 0)), now).label).toBe('Just now');
    expect(formatRelativeTime(iso(new Date(2026, 11, 3, 9, 0, 0)), now).full).toMatch(/3 Dec 2026/);
  });

  it('TEST-ODX-TIME-002: handles invalid dates without crashing', () => {
    expect(formatRelativeTime('not-a-date', now)).toEqual({ label: 'Recently', full: '' });
  });
});
