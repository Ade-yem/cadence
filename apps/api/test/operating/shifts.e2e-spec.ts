/**
 * @file TEST-MWP-SH-001..006: Store shifts lifecycle, server shift_id stamping, variance, and co-sign.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Shifts and handover (MWP-07)', () => {
  const { api, setup, storeTeam, post, actor } = operatingApp();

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

  it('TEST-W2R-SH-007: Production counts the materials it works from', async () => {
    const fresh = await setup();
    const store = fresh.departments.store;
    const { flour, sugar, loaf } = fresh.items;
    const receive = async (quantity: string) =>
      assertStatus(
        await post('/procurement/receipts', fresh.owner, {
          supplierId: fresh.supplierId,
          departmentId: store,
          supplierReference: `REF-${quantity}`,
          receivedOn: '2026-12-16',
          lines: [
            { itemId: flour, quantity, unitCost: '1' },
            { itemId: sugar, quantity, unitCost: '1' },
          ],
        }),
        201,
      );
    await receive('100');
    const line = [fresh.departments.production];
    const lead = await actor(fresh, 'PRODUCTION_SUPERVISOR', line);
    const next = await actor(fresh, 'PRODUCTION_SUPERVISOR', line);
    const items = (f: string, s: string) => [
      { kind: 'ITEM', itemId: flour, counted: f },
      { kind: 'ITEM', itemId: sugar, counted: s },
    ];
    const shift = assertStatus(
      await post('/shifts/open', lead, {
        departmentId: fresh.departments.production,
        counts: items('100', '100'),
      }),
      201,
    );

    // A batch and a delivery during the shift both change what should be there.
    const batch = assertStatus(
      await post('/production/batches', lead, {
        departmentId: fresh.departments.production,
        sourceDepartmentId: store,
        materials: [{ itemId: flour, quantity: '30' }],
        outputs: [{ itemId: loaf, quantity: '40' }],
      }),
      201,
    );
    expect(batch.shiftId).toBe(shift.id);
    await receive('5');

    const expected = async () =>
      assertStatus(
        await api('get', `/shifts/${shift.id}/reconciliation`, lead),
        200,
      ).lines.map((l: { kind: string; label: string; expected: string }) => [
        l.kind,
        l.label,
        l.expected,
      ]);
    const should = [
      ['ITEM', 'Flour', '75.0000'],
      ['ITEM', 'Sugar', '105.0000'],
    ];
    expect((await expected()).sort()).toEqual(should);

    const handOver = (counts: object[], explanation?: string, version = 1) =>
      post(`/shifts/${shift.id}/draft-handover`, lead, {
        expectedVersion: version,
        counts,
        ...(explanation ? { explanation } : {}),
      });
    assertStatus(
      await handOver(items('71', '105')),
      422,
      'SHIFT_VARIANCE_REASON_REQUIRED',
    );
    const waiting = assertStatus(
      await handOver(items('71', '105'), 'Bag split'),
      201,
    );
    // What arrives after the count is the next shift's.
    await receive('50');
    expect((await expected()).sort()).toEqual(should);

    const accept = (counts: object[], expectedVersion: number) =>
      post(`/shifts/${shift.id}/co-sign`, next, {
        decision: 'CO_SIGNED',
        counts,
        expectedVersion,
      });
    for (const wrong of [
      items('70', '105'),
      items('71', '105').slice(0, 1),
      [...items('71', '105'), { kind: 'ITEM', itemId: loaf, counted: '0' }],
    ])
      assertStatus(
        await accept(wrong, waiting.version),
        422,
        'VALIDATION_FAILED',
      );

    // Sent back and counted again: only the last count has to match.
    const returned = assertStatus(
      await post(`/shifts/${shift.id}/co-sign`, next, {
        decision: 'DISPUTED',
        comment: 'I count 122',
        expectedVersion: waiting.version,
      }),
      201,
    );
    const again = assertStatus(
      await handOver(items('122', '155'), 'Bag split', returned.version),
      201,
    );
    assertStatus(
      await accept(items('71', '105'), again.version),
      422,
      'VALIDATION_FAILED',
    );
    expect(
      assertStatus(await accept(items('122', '155'), again.version), 201)
        .status,
    ).toBe('SEALED');
  });

  it('TEST-W2R-SH-008: Dispatch counts blind, then explains what it finds', async () => {
    const fresh = await setup();
    const { dispatch } = fresh.departments;
    const { loaf } = fresh.items;
    const lead = await actor(fresh, 'DISPATCH_OFFICER', [dispatch]);
    const next = await actor(fresh, 'DISPATCH_OFFICER', [dispatch]);
    const adjust = async (quantity: string) =>
      assertStatus(
        await post('/inventory/adjustments', fresh.owner, {
          departmentId: dispatch,
          itemId: loaf,
          quantity,
          reason: 'Opening stock',
        }),
        201,
      );
    await adjust('100');
    const items = (loaves: string) => [
      { kind: 'ITEM', itemId: loaf, counted: loaves },
    ];
    const shift = assertStatus(
      await post('/shifts/open', lead, {
        departmentId: dispatch,
        counts: items('100'),
      }),
      201,
    );
    await adjust('-20');

    const figures = async (who: object) =>
      assertStatus(
        await api('get', `/shifts/${shift.id}/reconciliation`, who as Actor),
        200,
      );
    // Nothing gives the figure away before the count, and there is no cash line.
    expect(await figures(lead)).toMatchObject({
      hasVariance: null,
      lines: [{ kind: 'ITEM', itemId: loaf, expected: null, variance: null }],
    });
    // The owner oversees the shift and does see it.
    expect((await figures(fresh.owner)).lines).toMatchObject([
      { expected: '80.0000' },
    ]);

    const handOver = (body: object) =>
      post(`/shifts/${shift.id}/draft-handover`, lead, body);
    const saveCount = (counts: object[], expectedVersion: number) =>
      post(`/shifts/${shift.id}/count`, lead, { counts, expectedVersion });
    assertStatus(
      await handOver({ expectedVersion: 1, counts: items('80') }),
      409,
      'INVALID_STATUS_TRANSITION',
    );
    for (const wrong of [
      [{ kind: 'CASH', counted: '10' }],
      [...items('80'), ...items('81')],
      [{ kind: 'ITEM', itemId: fresh.items.flour, counted: '1' }],
    ])
      assertStatus(await saveCount(wrong, 1), 400, 'VALIDATION_FAILED');

    const saved = assertStatus(await saveCount(items('79'), 1), 201);
    expect(saved.status).toBe('DRAFT_HANDOVER');
    const seen = [
      { expected: '80.0000', counted: '79.0000', variance: '-1.0000' },
    ];
    expect(await figures(lead)).toMatchObject({
      hasVariance: true,
      lines: seen,
    });
    // The count is locked, and what moves afterwards belongs to the next shift.
    assertStatus(
      await saveCount(items('80'), saved.version),
      409,
      'INVALID_STATUS_TRANSITION',
    );
    assertStatus(
      await handOver({ expectedVersion: saved.version, counts: items('80') }),
      400,
      'VALIDATION_FAILED',
    );
    await adjust('5');
    expect((await figures(lead)).lines).toMatchObject(seen);
    assertStatus(
      await handOver({ expectedVersion: saved.version }),
      422,
      'SHIFT_VARIANCE_REASON_REQUIRED',
    );
    const waiting = assertStatus(
      await handOver({
        expectedVersion: saved.version,
        explanation: 'One crushed',
      }),
      201,
    );
    expect(waiting.status).toBe('AWAITING_INCOMING_SIGNOFF');
    expect(
      waiting.counts.filter((c: { phase: string }) => c.phase === 'CLOSING'),
    ).toHaveLength(1);

    // Sent back: it is counted blind again, and only the new count has to match.
    const sign = (body: object) =>
      post(`/shifts/${shift.id}/co-sign`, next, body);
    const returned = assertStatus(
      await sign({
        decision: 'DISPUTED',
        comment: 'I count 85',
        expectedVersion: waiting.version,
      }),
      201,
    );
    expect((await figures(lead)).lines).toMatchObject([{ expected: null }]);
    const again = assertStatus(
      await saveCount(items('85'), returned.version),
      201,
    );
    expect(await figures(lead)).toMatchObject({ hasVariance: false });
    const handed = assertStatus(
      await handOver({ expectedVersion: again.version }),
      201,
    );
    assertStatus(
      await sign({
        decision: 'CO_SIGNED',
        counts: items('79'),
        expectedVersion: handed.version,
      }),
      422,
      'VALIDATION_FAILED',
    );
    expect(
      assertStatus(
        await sign({
          decision: 'CO_SIGNED',
          counts: items('85'),
          expectedVersion: handed.version,
        }),
        201,
      ).status,
    ).toBe('SEALED');
  });

  it('TEST-W2R-SH-009: only Dispatch saves a count before handing over', async () => {
    const fresh = await setup();
    const line = [fresh.departments.production];
    const lead = await actor(fresh, 'PRODUCTION_SUPERVISOR', line);
    const counts = [{ kind: 'ITEM', itemId: fresh.items.flour, counted: '0' }];
    const shift = assertStatus(
      await post('/shifts/open', lead, {
        departmentId: fresh.departments.production,
        counts,
      }),
      201,
    );
    assertStatus(
      await post(`/shifts/${shift.id}/count`, lead, {
        counts,
        expectedVersion: 1,
      }),
      400,
      'VALIDATION_FAILED',
    );
    assertStatus(
      await post(`/shifts/${shift.id}/draft-handover`, lead, {
        expectedVersion: 1,
      }),
      400,
      'VALIDATION_FAILED',
    );
  });
});
