/**
 * @file List responses the client admin depends on: staff scopes and the role type filter.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it, beforeAll } from 'vitest';
import { assertStatus, readinessApp, type Tenant } from './fixtures.js';

describe('Staff scopes and role type filter', () => {
  const { api, tenant, member } = readinessApp();
  let owner: Tenant;
  let other: Tenant;

  beforeAll(async () => {
    owner = await tenant();
    other = await tenant();
    await member(owner, 'RECEPTIONIST');
  });

  it('returns each membership with its branch and department scopes', async () => {
    const body = assertStatus(await api('get', '/staff', owner), 200);
    const staff = body.data.find(
      (row: { roleKey: string }) => row.roleKey === 'RECEPTIONIST',
    );
    expect(staff.branchIds).toEqual([owner.branchId]);
    expect(staff.departmentIds).toEqual([owner.departmentId]);
    for (const row of body.data) {
      expect(Array.isArray(row.branchIds)).toBe(true);
      expect(Array.isArray(row.departmentIds)).toBe(true);
    }
  });

  it('never leaks another tenant scopes', async () => {
    const body = assertStatus(await api('get', '/staff', owner), 200);
    const ids = body.data.flatMap(
      (row: { branchIds: string[] }) => row.branchIds,
    );
    expect(ids).not.toContain(other.branchId);
  });

  it('keeps scopes correct on later pages', async () => {
    const body = assertStatus(
      await api(
        'get',
        '/staff?page=2&pageSize=1&sort=createdAt&order=asc',
        owner,
      ),
      200,
    );
    expect(body.data).toHaveLength(1);
    expect(body.data[0].departmentIds).toEqual([owner.departmentId]);
    expect(body.page.totalRecords).toBe(2);
  });

  it('filters roles by system and custom, with totals to match', async () => {
    assertStatus(
      await api('post', '/roles', owner).send({
        code: 'NIGHT_LEAD',
        name: 'Night Lead',
        baseRoleKey: 'MANAGER',
        permissions: ['branches:read'],
      }),
      201,
    );
    const custom = assertStatus(
      await api('get', '/roles?type=custom', owner),
      200,
    );
    expect(custom.data.map((r: { code: string }) => r.code)).toEqual([
      'NIGHT_LEAD',
    ]);
    expect(custom.page.totalRecords).toBe(1);

    const system = assertStatus(
      await api('get', '/roles?type=system', owner),
      200,
    );
    expect(system.data.every((r: { isSystem: boolean }) => r.isSystem)).toBe(
      true,
    );
    const all = assertStatus(await api('get', '/roles', owner), 200);
    expect(all.page.totalRecords).toBe(system.page.totalRecords + 1);
  });

  it('lets a manager invite every operational role on a plan without all modules', async () => {
    // A tenant without a subscription gets the fallback plan, which lacks several modules.
    const starter = await tenant();
    const manager = await member(starter, 'MANAGER');
    for (const roleKey of [
      'RECEPTIONIST',
      'PRODUCTION_SUPERVISOR',
      'DISPATCH_OFFICER',
    ]) {
      const response = await api('post', '/staff', manager)
        .set('Idempotency-Key', randomUUID())
        .send({
          email: `${roleKey.toLowerCase()}-${randomUUID()}@cadence.test`,
          displayName: 'New Hire',
          roleKey,
          branchIds: [starter.branchId],
          departmentIds: [],
        });
      assertStatus(response, 202);
    }
    assertStatus(
      await api('post', '/staff', manager)
        .set('Idempotency-Key', randomUUID())
        .send({
          email: `o-${randomUUID()}@cadence.test`,
          displayName: 'Boss',
          roleKey: 'OWNER',
          branchIds: [],
          departmentIds: [],
        }),
      403,
      'ROLE_ASSIGNMENT_FORBIDDEN',
    );
  });

  it('rejects an unknown role type', async () => {
    assertStatus(
      await api('get', '/roles?type=other', owner),
      400,
      'VALIDATION_FAILED',
    );
  });
});
