/**
 * @file TEST-MWP-SH-001..006: Store shifts lifecycle, server shift_id stamping, variance, and co-sign.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Shifts and handover (MWP-07)', () => {
  const { api, setup, storeTeam, post } = operatingApp();

  let op: Operating;
  let manager: Actor;
  let secondMember: Actor;

  beforeAll(async () => {
    op = await setup();
    const team = await storeTeam(op);
    manager = team.manager;
    secondMember = team.secondMember;
  });

  it('TEST-MWP-SH-001 & 002 & 004 & 005 & 006: full shift lifecycle', async () => {
    // 1. Open shift
    const shift = assertStatus(
      await post('/shifts/open', manager, {
        departmentId: op.departments.store,
        counts: [
          { kind: 'CASH', counted: '5000.0000', currency: 'NGN' },
          { kind: 'ITEM', itemId: op.items.flour, counted: '100.0000' },
        ],
      }),
      201,
    );
    expect(shift.status).toBe('OPEN');

    // TEST-MWP-SH-001: Opening a second shift returns 409 SHIFT_ALREADY_OPEN
    const secondOpen = await post('/shifts/open', secondMember, {
      departmentId: op.departments.store,
      counts: [{ kind: 'CASH', counted: '0.0000', currency: 'NGN' }],
    });
    expect(secondOpen.status).toBe(409);
    expect(secondOpen.body.code).toBe('SHIFT_ALREADY_OPEN');

    // TEST-MWP-SH-002: Receipt and cash posted during shift carry server-stamped shiftId
    const rc = assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        supplierReference: 'SH-RCV-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '20', unitCost: '850.00' }],
      }),
      201,
    );
    expect(rc.shiftId).toBe(shift.id);

    const ex = assertStatus(
      await post('/expenses', manager, {
        departmentId: op.departments.store,
        category: 'FUEL',
        amount: '500',
        reason: 'Van fuel',
      }),
      201,
    );
    expect(ex.shiftId).toBe(shift.id);

    // TEST-MWP-SH-004: Non-zero variance without explanation returns 422 and saves nothing
    const badHandover = await post(
      `/shifts/${shift.id}/draft-handover`,
      manager,
      {
        expectedVersion: shift.version,
        counts: [
          { kind: 'CASH', counted: '4000.0000', currency: 'NGN' }, // expected 4500
          { kind: 'ITEM', itemId: op.items.flour, counted: '120.0000' },
        ],
      },
    );
    expect(badHandover.status).toBe(422);
    expect(badHandover.body.code).toBe('SHIFT_VARIANCE_REASON_REQUIRED');

    // Valid handover with explanation
    const drafted = assertStatus(
      await post(`/shifts/${shift.id}/draft-handover`, manager, {
        expectedVersion: shift.version,
        counts: [
          { kind: 'CASH', counted: '4000.0000', currency: 'NGN' },
          { kind: 'ITEM', itemId: op.items.flour, counted: '120.0000' },
        ],
        explanation: '500 change given to dispatch',
      }),
      201,
    );
    expect(drafted.status).toBe('AWAITING_INCOMING_SIGNOFF');

    // TEST-MWP-SH-005: Outgoing person cannot co-sign their own handover
    const selfSign = await post(`/shifts/${shift.id}/co-sign`, manager, {
      decision: 'CO_SIGNED',
      expectedVersion: drafted.version,
    });
    expect(selfSign.status).toBe(403);

    // TEST-MWP-SH-006: Second member co-signs and seals atomically
    const sealed = assertStatus(
      await post(`/shifts/${shift.id}/co-sign`, secondMember, {
        decision: 'CO_SIGNED',
        comment: 'Verified',
        expectedVersion: drafted.version,
      }),
      201,
    );
    expect(sealed.status).toBe('SEALED');
    expect(sealed.sealedAt).toBeTruthy();

    // Current shift is now empty (no live shift)
    const current = assertStatus(
      await api(
        'get',
        `/shifts/current?departmentId=${op.departments.store}`,
        manager,
      ),
      200,
    );
    expect(current?.id).toBeUndefined();
  });
});
