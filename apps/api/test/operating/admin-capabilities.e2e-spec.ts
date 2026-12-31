/**
 * @file Phase 4 integration tests for department capabilities (ADM-10.1..10.4, TEST-ADM-038, 039).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Operating } from './fixtures.js';

describe('Department capabilities (ADM-10.1..10.4)', () => {
  const { api, setup, actor, post } = operatingApp();
  let op: Operating;

  beforeAll(async () => {
    op = await setup();
  });

  it('TEST-ADM-038: turns off take_orders on Reception and refuses with 403 CAPABILITY_OFF', async () => {
    const receptionist = await actor(op, 'RECEPTIONIST', [
      op.departments.reception,
    ]);

    // Reject capability from another department type
    const bad = await api(
      'patch',
      `/departments/${op.departments.reception}`,
      op.owner,
    ).send({ capabilities: ['record_batches'] });
    expect(bad.status).toBe(400);

    // Disable take_orders on Reception
    const updated = assertStatus(
      await api(
        'patch',
        `/departments/${op.departments.reception}`,
        op.owner,
      ).send({ capabilities: ['take_payments'], requiresShift: false }),
      200,
    );
    expect(updated.capabilities).toEqual(['take_payments']);
    expect(updated.requiresShift).toBe(false);

    // GET /me exposes department capabilities
    const me = assertStatus(await api('get', '/me', receptionist), 200);
    const recDept = me.activeContext.departments.find(
      (d: { id: string }) => d.id === op.departments.reception,
    );
    expect(recDept.capabilities).toEqual(['take_payments']);
    expect(recDept.requiresShift).toBe(false);

    // Trying to take an order in that department is refused with 403 CAPABILITY_OFF
    const denied = await post('/orders', receptionist, {
      departmentId: op.departments.reception,
      lines: [{ itemId: op.items.loaf, quantity: '1' }],
    });
    assertStatus(denied, 403, 'CAPABILITY_OFF');
  });

  it('TEST-ADM-039: backfills capabilities on newly created departments by type', async () => {
    const created = assertStatus(
      await api('post', '/departments', op.owner).send({
        branchId: op.branchId,
        name: 'Line 2 Bakery',
        code: 'LINE2',
        type: 'PRODUCTION',
      }),
      201,
    );
    expect(created.capabilities).toEqual(
      expect.arrayContaining(['record_batches', 'record_waste', 'send_to_dispatch']),
    );
    expect(created.requiresShift).toBe(true);
  });
});
