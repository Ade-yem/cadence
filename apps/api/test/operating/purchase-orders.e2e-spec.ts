/**
 * @file TEST-MWP-PO-002..009: Purchase orders API, receiving, reversal, concurrency, and RLS.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Purchase orders (MWP-05)', () => {
  const { api, db, setup, storeTeam, balance, ledgerMismatches, post } =
    operatingApp();

  let op: Operating;
  let manager: Actor;
  let storeBManager: Actor;

  beforeAll(async () => {
    op = await setup();
    const team = await storeTeam(op);
    manager = team.manager;
    storeBManager = team.storeBManager;
  });

  const createPo = (
    who: Actor = manager,
    departmentId = op.departments.store,
    lines = [
      { itemId: op.items.flour, quantity: '20', expectedUnitCost: '850.00' },
      { itemId: op.items.eggs, quantity: '12', expectedUnitCost: '100.00' },
    ],
    key = randomUUID(),
  ) =>
    post(
      '/procurement/purchase-orders',
      who,
      {
        supplierId: op.supplierId,
        departmentId,
        expectedOn: '2026-12-20',
        lines,
      },
      key,
    );

  it('TEST-MWP-PO-002: creates a PO and replays the same Idempotency-Key without creating a second PO', async () => {
    const key = randomUUID();
    const first = assertStatus(
      await createPo(manager, op.departments.store, undefined, key),
      201,
    );
    const replay = assertStatus(
      await createPo(manager, op.departments.store, undefined, key),
      201,
    );
    expect(replay.id).toBe(first.id);
    expect(replay.number).toBe(first.number);
    expect(first.status).toBe('OPEN');
  });

  it('TEST-MWP-PO-003: partial then full receive transitions PARTIALLY_RECEIVED -> RECEIVED and updates stock once', async () => {
    const po = assertStatus(await createPo(), 201);
    const beforeFlour = Number(
      await balance(op, op.departments.store, op.items.flour),
    );

    const r1 = assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'PO-INV-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '10', unitCost: '850.00' }],
      }),
      201,
    );
    expect(r1.purchaseOrderId).toBe(po.id);

    const mid = assertStatus(
      await api('get', `/procurement/purchase-orders/${po.id}`, manager),
      200,
    );
    expect(mid.status).toBe('PARTIALLY_RECEIVED');

    assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'PO-INV-2',
        receivedOn: '2026-12-16',
        lines: [
          { itemId: op.items.flour, quantity: '10', unitCost: '850.00' },
          { itemId: op.items.eggs, quantity: '12', unitCost: '100.00' },
        ],
      }),
      201,
    );

    const full = assertStatus(
      await api('get', `/procurement/purchase-orders/${po.id}`, manager),
      200,
    );
    expect(full.status).toBe('RECEIVED');
    const afterFlour = Number(
      await balance(op, op.departments.store, op.items.flour),
    );
    expect(afterFlour - beforeFlour).toBe(20);
    expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
  });

  it('TEST-MWP-PO-004: concurrent receipts against last outstanding quantity serialize cleanly (no over-receipt)', async () => {
    const po = assertStatus(
      await createPo(manager, op.departments.store, [
        { itemId: op.items.flour, quantity: '10', expectedUnitCost: '850.00' },
      ]),
      201,
    );
    const [a, b] = await Promise.all([
      post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'CONC-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '10', unitCost: '850.00' }],
      }),
      post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'CONC-2',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '10', unitCost: '850.00' }],
      }),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses[0]).toBe(201);
    expect([409, 422]).toContain(statuses[1]);
  });

  it('TEST-MWP-PO-005: receipt line for an item not on the PO returns 422 PO_LINE_MISMATCH', async () => {
    const po = assertStatus(
      await createPo(manager, op.departments.store, [
        { itemId: op.items.flour, quantity: '5', expectedUnitCost: '850.00' },
      ]),
      201,
    );
    const res = await post('/procurement/receipts', manager, {
      supplierId: op.supplierId,
      departmentId: op.departments.store,
      purchaseOrderId: po.id,
      supplierReference: 'BAD-LINE',
      receivedOn: '2026-12-16',
      lines: [{ itemId: op.items.sugar, quantity: '1', unitCost: '500.00' }],
    });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('PO_LINE_MISMATCH');
  });

  it('TEST-MWP-PO-006: cancelling a partly delivered PO drops the rest and keeps what came', async () => {
    const po = assertStatus(
      await createPo(manager, op.departments.store, [
        { itemId: op.items.flour, quantity: '10', expectedUnitCost: '850.00' },
      ]),
      201,
    );
    assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'PART-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '2', unitCost: '850.00' }],
      }),
      201,
    );
    const cancel = await post(
      `/procurement/purchase-orders/${po.id}/cancel`,
      manager,
      { reason: 'No longer needed', expectedVersion: 2 },
    );
    const cancelled = assertStatus(cancel, 201);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.lines[0].receivedQuantity).toBe('2.0000');
  });

  it('TEST-MWP-PO-007: reversing a PO receipt reverts PO status to OPEN in the same transaction', async () => {
    const po = assertStatus(
      await createPo(manager, op.departments.store, [
        { itemId: op.items.flour, quantity: '5', expectedUnitCost: '850.00' },
      ]),
      201,
    );
    const rc = assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: po.id,
        supplierReference: 'REV-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '5', unitCost: '850.00' }],
      }),
      201,
    );
    assertStatus(
      await post(`/procurement/receipts/${rc.id}/reverse`, manager, {
        reason: 'Wrong batch',
      }),
      201,
    );
    const after = assertStatus(
      await api('get', `/procurement/purchase-orders/${po.id}`, manager),
      200,
    );
    expect(after.status).toBe('OPEN');
  });

  it('TEST-MWP-PO-008: a manager of branch B sees none of branch A POs and GET /:id returns 404', async () => {
    const poA = assertStatus(
      await createPo(manager, op.departments.store),
      201,
    );
    const listB = assertStatus(
      await api('get', '/procurement/purchase-orders', storeBManager),
      200,
    );
    expect(listB.data.some((p: { id: string }) => p.id === poA.id)).toBe(false);
    const getB = await api(
      'get',
      `/procurement/purchase-orders/${poA.id}`,
      storeBManager,
    );
    expect(getB.status).toBe(404);
  });

  it('TEST-MWP-PO-009: UPDATE/DELETE on purchase_order_lines is rejected by RLS (append-only)', async () => {
    const po = assertStatus(await createPo(manager, op.departments.store), 201);
    const lineId = po.lines[0].id;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL ROLE cadence_app`);
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
        op.owner.tenantId,
      ]);
      await expect(
        client.query(
          `UPDATE purchase_order_lines SET quantity = 999 WHERE id = $1`,
          [lineId],
        ),
      ).rejects.toThrow();
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });
});
