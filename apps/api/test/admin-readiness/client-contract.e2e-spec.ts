/**
 * @file Contract guard between the API and the `apps/app` response fixtures.
 *
 * The client tests run against `apps/app/src/test-fixtures/api-responses.json`, which is
 * captured from this API. This suite fails when the live response shapes drift away from
 * it. Regenerate with `CAPTURE_CLIENT_FIXTURES=1 pnpm --filter @repo/api test:e2e client-contract`.
 */
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MailService } from '../../src/common/mail/mail.service.js';
import {
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

const FIXTURE_URL = new URL(
  '../../../app/src/test-fixtures/api-responses.json',
  import.meta.url,
);

/** Reduces a JSON value to its structure so volatile values do not matter. */
function shape(value: unknown): unknown {
  if (value === null) return 'null';
  if (Array.isArray(value))
    return value.length ? [value.map(shape).reduce(merge)] : [];
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, shape(child)]),
    );
  return typeof value;
}

/** Merges two shapes of rows from one list, where nullable fields differ per row. */
function merge(a: unknown, b: unknown): unknown {
  if (a === 'null') return b;
  return a;
}

/** `null` in either shape is compatible with any type, because the field is nullable. */
function assertCompatible(actual: unknown, expected: unknown, path: string) {
  if (actual === 'null' || expected === 'null') return;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length && actual.length)
      assertCompatible(actual[0], expected[0], `${path}[0]`);
    return;
  }
  if (expected && typeof expected === 'object') {
    expect(Object.keys(actual as object).sort(), `${path} keys`).toEqual(
      Object.keys(expected).sort(),
    );
    for (const key of Object.keys(expected))
      assertCompatible(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        `${path}.${key}`,
      );
    return;
  }
  expect(actual, path).toEqual(expected);
}

describe('Client response contract', () => {
  const { api, tenant, db, service } = readinessApp();
  let owner: Tenant;
  const captured: Record<string, unknown> = {};

  beforeAll(async () => {
    const send = vi.fn().mockResolvedValue('SENT');
    service(MailService).send = send;
    owner = await tenant();
    await setPlan(db, owner.tenantId);
    assertStatus(
      await api('post', '/items', owner).send({
        sku: 'RAW-FLOUR',
        name: 'Flour',
        itemType: 'RAW_MATERIAL',
        uom: 'KILOGRAM',
      }),
      201,
    );
    assertStatus(
      await api('post', '/suppliers', owner).send({ name: 'Mill Supplies' }),
      201,
    );
    assertStatus(
      await api('post', '/customers', owner).send({
        displayName: 'Ade Stores',
      }),
      201,
    );
    const email = `contract-${randomUUID()}@cadence.test`;
    assertStatus(
      await api('post', '/staff', owner)
        .set('Idempotency-Key', randomUUID())
        .send({
          email,
          displayName: 'Invitee Person',
          roleKey: 'RECEPTIONIST',
          branchIds: [owner.branchId],
          departmentIds: [owner.departmentId],
        }),
      202,
    );
    const link = String(send.mock.calls.at(-1)?.[0]?.html ?? '');
    const token = /token=([A-Za-z0-9_-]+)/.exec(link)?.[1];
    expect(token, 'invitation token in email').toBeTruthy();
    captured.invitationPreview = assertStatus(
      await api('get', '/invitations/preview').query({ token }),
      200,
    );

    const reads: Record<string, string> = {
      me: '/me',
      branches: '/branches',
      departments: '/departments',
      staff: '/staff',
      roles: '/roles',
      items: '/items',
      suppliers: '/suppliers',
      customers: '/customers',
      auditEvents: '/audit-events?limit=2',
      subscription: '/subscriptions/current',
      tenantProfile: '/tenants/current',
      tenantSettings: '/tenants/current/settings',
      invitations: '/staff/invitations',
    };
    for (const [name, path] of Object.entries(reads))
      captured[name] = assertStatus(await api('get', path, owner), 200);
  });

  it('matches the committed client fixtures', async () => {
    if (process.env.CAPTURE_CLIENT_FIXTURES === '1') {
      await writeFile(FIXTURE_URL, `${JSON.stringify(captured, null, 2)}\n`);
      return;
    }
    const committed = JSON.parse(await readFile(FIXTURE_URL, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(Object.keys(committed).sort()).toEqual(Object.keys(captured).sort());
    for (const key of Object.keys(committed))
      assertCompatible(shape(captured[key]), shape(committed[key]), key);
  });
});
