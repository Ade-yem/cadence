import { beforeAll, describe, expect, it } from 'vitest';
import {
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

const profile = '/tenants/current';
const settings = `${profile}/settings`;

describe('ADM-04 tenant profile and settings', () => {
  const { api, audit, db, member, tenant } = readinessApp();
  let owner: Tenant;
  let foreign: Tenant;

  beforeAll(async () => {
    [owner, foreign] = await Promise.all([tenant(), tenant()]);
  });

  it('TEST-ADM-TEN-001 returns only the selected tenant profile', async () => {
    expect(assertStatus(await api('get', profile, owner), 200)).toEqual({
      id: owner.tenantId,
      name: owner.name,
      logoUrl: null,
      contactEmail: null,
      contactPhone: null,
      address: null,
      businessType: null,
      registrationNumber: null,
      defaultCurrency: expect.any(String),
      status: 'ACTIVE',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    for (const method of ['get', 'patch'] as const) {
      assertStatus(
        await api(method, profile, owner).set('x-tenant-id', foreign.tenantId),
        403,
        'ACTIVE_TENANT_REQUIRED',
      );
    }
  });

  it('TEST-ADM-TEN-002 persists profile changes and propagates the logo to /me', async () => {
    const fields = {
      contactEmail: 'orders@cadence.test',
      address: '42 Main Street',
      logoUrl: 'https://cadence.test/logo.png',
    };
    expect(
      assertStatus(await api('patch', profile, owner).send(fields), 200),
    ).toMatchObject(fields);
    expect(
      assertStatus(await api('get', '/me', owner), 200).activeContext
        .tenantLogoUrl,
    ).toBe(fields.logoUrl);
    expect(await audit(owner, 'tenant:profile:update', owner.tenantId)).toEqual(
      {
        changedFields: expect.arrayContaining(Object.keys(fields)),
      },
    );
    expect(
      assertStatus(
        await api('patch', profile, owner).send({ logoUrl: null }),
        200,
      ).logoUrl,
    ).toBeNull();
  });

  it('TEST-ADM-TEN-003 records a denied manager update', async () => {
    const manager = await member(owner, 'MANAGER');
    assertStatus(
      await api('patch', profile, manager).send({ name: 'Denied bakery' }),
      403,
      'SCOPE_FORBIDDEN',
    );
    const result = await db.query(
      "SELECT 1 FROM audit_events WHERE tenant_id = $1 AND actor_membership_id = $2 AND action LIKE '%denied%'",
      [owner.tenantId, manager.membershipId],
    );
    expect(result.rowCount).toBeGreaterThan(0);
  });

  it.each([
    { logoUrl: 'http://cadence.test/image.png' },
    { logoUrl: 'https://user:pass@cadence.test/image.png' },
    {
      logoUrl: `https://cadence.test/${'a'.repeat(2049 - 'https://cadence.test/'.length)}`,
    },
    { logoUrl: 'javascript:void(0)' },
    { defaultCurrency: 'NGN' },
    { status: 'INACTIVE' },
  ])(
    'TEST-ADM-TEN-004 rejects invalid or read-only input %#',
    async (payload) => {
      assertStatus(
        await api('patch', profile, owner).send(payload),
        400,
        'VALIDATION_FAILED',
      );
    },
  );

  it('TEST-ADM-TEN-005 refuses changing the business name (ADM-11.5)', async () => {
    assertStatus(
      await api('patch', profile, owner).send({
        name: ` ${foreign.name.toUpperCase()} `,
      }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('TEST-ADM-TEN-006 gives a fresh tenant defaults without writing it', async () => {
    const fresh = await tenant();
    const readRow = async () =>
      (
        await db.query(
          'SELECT updated_at, settings FROM tenants WHERE id = $1',
          [fresh.tenantId],
        )
      ).rows[0];
    const before = await readRow();
    expect(assertStatus(await api('get', settings, fresh), 200)).toEqual({
      settingsVersion: 0,
      thresholds: {
        stockVariancePercent: '2.00',
        stockVarianceAbsoluteQty: '0',
        cashVarianceAmount: '0.0000',
        transferDisputeQty: '0',
        expenseApprovalAmount: '0.0000',
        lowStockAlertsEnabled: true,
      },
      credit: {
        defaultCustomerCreditCeiling: '0.0000',
        maxCustomerCreditCeiling: '0.0000',
        blockSalesOverCeiling: true,
      },
      notifications: { alertChannels: ['IN_APP'] },
      shiftTimes: {
        morning: { from: '06:00', to: '14:00' },
        evening: { from: '14:00', to: '22:00' },
      },
    });
    expect(await readRow()).toEqual(before);
  });

  it('TEST-ADM-TEN-007/008/012 versions atomically and audits allowlisted changes', async () => {
    const fresh = await tenant();
    const save = (expectedVersion: number, cashVarianceAmount: string) =>
      api('patch', settings, fresh).send({
        expectedVersion,
        thresholds: { cashVarianceAmount },
      });
    expect(assertStatus(await save(0, '12.3400'), 200)).toMatchObject({
      settingsVersion: 1,
    });
    expect(
      await audit(fresh, 'tenant:settings:update', fresh.tenantId),
    ).toEqual({
      changes: [
        {
          field: 'thresholds.cashVarianceAmount',
          from: '0.0000',
          to: '12.3400',
        },
      ],
    });
    assertStatus(await save(0, '50.0000'), 409, 'STALE_SETTINGS');
    expect(
      assertStatus(await api('get', settings, fresh), 200).thresholds
        .cashVarianceAmount,
    ).toBe('12.3400');
    const results = await Promise.all([save(1, '21.0000'), save(1, '22.0000')]);
    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    const winner = results.find((result) => result.status === 200)!;
    assertStatus(
      results.find((result) => result.status === 409)!,
      409,
      'STALE_SETTINGS',
    );
    expect(assertStatus(await api('get', settings, fresh), 200)).toMatchObject({
      settingsVersion: 2,
      thresholds: {
        cashVarianceAmount: winner.body.thresholds.cashVarianceAmount,
      },
    });
  });

  it.each([
    { thresholds: { cashVarianceAmount: '-1' } },
    { thresholds: { cashVarianceAmount: '1.23456' } },
    { thresholds: { cashVarianceAmount: 1.5 } },
    { thresholds: { stockVariancePercent: '100.01' } },
    {
      credit: {
        defaultCustomerCreditCeiling: '5',
        maxCustomerCreditCeiling: '4',
      },
    },
  ])(
    'TEST-ADM-TEN-009 rejects invalid threshold or credit input %#',
    async (payload) => {
      assertStatus(
        await api('patch', settings, foreign).send({
          expectedVersion: 0,
          ...payload,
        }),
        400,
        'VALIDATION_FAILED',
      );
    },
  );

  it.each([
    ['MANAGER', 200],
    ['RECEPTIONIST', 403],
    ['PRODUCTION_SUPERVISOR', 403],
    ['DISPATCH_OFFICER', 403],
  ] as const)(
    'TEST-ADM-TEN-010 applies the settings boundaries to %s',
    async (role, readStatus) => {
      const actor = await member(owner, role);
      assertStatus(
        await api('get', settings, actor),
        readStatus,
        readStatus === 403 ? 'SCOPE_FORBIDDEN' : undefined,
      );
      assertStatus(
        await api('patch', settings, actor).send({ expectedVersion: 0 }),
        403,
        'SCOPE_FORBIDDEN',
      );
    },
  );

  it('TEST-ADM-TEN-010 rejects settings management outside the base role ceiling', async () => {
    assertStatus(
      await api('post', '/roles', owner).send({
        code: 'SETTINGS_EDITOR',
        name: 'Settings editor',
        baseRoleKey: 'MANAGER',
        permissions: ['settings:manage'],
      }),
      403,
    );
  });

  it('TEST-ADM-TEN-011 reports customers above the new ceiling without changing them', async () => {
    const fresh = await tenant();
    await setPlan(db, fresh.tenantId);
    const save = (expectedVersion: number, maxCustomerCreditCeiling: string) =>
      api('patch', settings, fresh).send({
        expectedVersion,
        credit: { maxCustomerCreditCeiling },
      });
    assertStatus(await save(0, '100.0000'), 200);
    for (const suffix of ['A', 'B', 'C']) {
      assertStatus(
        await api('post', '/customers', fresh).send({
          displayName: `Customer ${suffix}`,
          creditCeiling: '30.0000',
        }),
        201,
      );
    }
    const records = async () =>
      (
        await db.query(
          'SELECT id, credit_ceiling, updated_at FROM customers WHERE tenant_id = $1 ORDER BY id',
          [fresh.tenantId],
        )
      ).rows;
    const before = await records();
    expect(assertStatus(await save(1, '20.0000'), 200)).toMatchObject({
      meta: { customersAboveCeiling: 3 },
    });
    expect(await records()).toEqual(before);
  });
});
