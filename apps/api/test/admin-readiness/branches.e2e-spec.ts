import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus, readinessApp, type Tenant } from './fixtures.js';

describe('ADM-05 branch updates', () => {
  const { api, audit, db, member, tenant } = readinessApp();
  let owner: Tenant;
  let foreign: Tenant;
  const path = (id: string) => `/branches/${id}`;

  beforeAll(async () => {
    [owner, foreign] = await Promise.all([tenant(), tenant()]);
  });

  async function secondary(actor = owner) {
    return (
      await db.query<{ id: string }>(
        "INSERT INTO branches (tenant_id, name, code, timezone, status) VALUES ($1, 'Second Branch', $2, 'Africa/Lagos', 'ACTIVE') RETURNING id",
        [actor.tenantId, randomUUID().slice(0, 8).toUpperCase()],
      )
    ).rows[0]!.id;
  }

  it('TEST-ADM-BR-001 updates fields, validates the assigned manager and records an audit', async () => {
    const manager = await member(owner, 'MANAGER');
    const payload = {
      name: 'Updated branch',
      code: 'UPDATED',
      timezone: 'Africa/Lagos',
      address: '42 Main St',
      contactEmail: 'branch@cadence.test',
      contactPhone: '+2348012345678',
      managerMembershipId: manager.membershipId,
    };
    expect(
      assertStatus(
        await api('patch', path(owner.branchId), owner).send(payload),
        200,
      ),
    ).toMatchObject(payload);
    expect(await audit(owner, 'branch:update', owner.branchId)).toEqual({
      changedFields: expect.arrayContaining(Object.keys(payload)),
    });
    expect(
      assertStatus(
        await api('patch', path(owner.branchId), owner).send({
          managerMembershipId: null,
        }),
        200,
      ).managerMembershipId,
    ).toBeNull();
  });

  it('TEST-ADM-BR-002 rejects duplicate codes and invalid timezones', async () => {
    const other = await secondary();
    const {
      rows: [branch],
    } = await db.query('SELECT code FROM branches WHERE id = $1', [other]);
    assertStatus(
      await api('patch', path(owner.branchId), owner).send({
        code: branch.code,
      }),
      409,
      'CONFLICT',
    );
    assertStatus(
      await api('patch', path(owner.branchId), owner).send({
        timezone: 'Mars/Base',
      }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('TEST-ADM-BR-003 hides unassigned and foreign branch IDs', async () => {
    const manager = await member(owner, 'MANAGER');
    for (const [actor, target] of [
      [manager, await secondary()],
      [owner, foreign.branchId],
    ] as const) {
      assertStatus(
        await api('patch', path(target), actor).send({ name: 'Denied update' }),
        404,
        'RESOURCE_NOT_FOUND',
      );
    }
  });

  it('TEST-ADM-BR-004 rejects foreign, inactive and unassigned managers', async () => {
    const inactive = await member(owner, 'MANAGER');
    const unassigned = await member(owner, 'MANAGER');
    await db.query(
      "UPDATE tenant_memberships SET status = 'INACTIVE' WHERE id = $1",
      [inactive.membershipId],
    );
    await db.query('DELETE FROM membership_branches WHERE membership_id = $1', [
      unassigned.membershipId,
    ]);
    for (const managerMembershipId of [
      foreign.membershipId,
      inactive.membershipId,
      unassigned.membershipId,
    ]) {
      assertStatus(
        await api('patch', path(owner.branchId), owner).send({
          managerMembershipId,
        }),
        400,
        'VALIDATION_FAILED',
      );
    }
  });

  it('TEST-ADM-BR-005 prevents deactivation of the last active branch', async () => {
    const fresh = await tenant();
    assertStatus(
      await api('patch', path(fresh.branchId), fresh).send({
        status: 'INACTIVE',
      }),
      409,
      'INVALID_STATUS_TRANSITION',
    );
  });

  it('TEST-ADM-BR-006/008 rejects inactive selectors, preserves assignments and audits the transition', async () => {
    const fresh = await tenant();
    await secondary(fresh);
    const linkedRows = async () =>
      (
        await db.query(
          `SELECT
        (SELECT count(*) FROM departments WHERE branch_id = $1) AS departments,
        (SELECT count(*) FROM membership_branches WHERE branch_id = $1) AS assignments`,
          [fresh.branchId],
        )
      ).rows[0];
    const before = await linkedRows();
    expect(
      assertStatus(
        await api('patch', path(fresh.branchId), fresh).send({
          status: 'INACTIVE',
        }),
        200,
      ).status,
    ).toBe('INACTIVE');
    expect(await audit(fresh, 'branch:status:update', fresh.branchId)).toEqual({
      from: 'ACTIVE',
      to: 'INACTIVE',
    });
    for (const [selector, id] of [
      ['branch', fresh.branchId],
      ['department', fresh.departmentId],
    ]) {
      assertStatus(
        await api('get', '/branches', fresh).set(`x-${selector}-id`, id!),
        403,
        'SCOPE_FORBIDDEN',
      );
      expect(
        assertStatus(
          await api('get', '/me', fresh).set(`x-${selector}-id`, id!),
          200,
        ).activeContext.selectorErrors,
      ).toContainEqual(
        expect.objectContaining({ selector, code: 'SCOPE_FORBIDDEN' }),
      );
    }
    expect(await linkedRows()).toEqual(before);
  });

  it('TEST-ADM-X-001 validates unknown properties on existing routes', async () => {
    const response = await api('post', '/branches', foreign).send({
      name: 'Unexpected input',
      code: 'UNKNOWN',
      foo: 1,
    });
    expect(assertStatus(response, 400, 'VALIDATION_FAILED')).toMatchObject({
      requestId: expect.any(String),
      message: expect.any(String),
    });
  });
});
