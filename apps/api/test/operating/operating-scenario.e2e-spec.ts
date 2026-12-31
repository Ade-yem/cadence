/**
 * @file TEST-OPW-E2E-001..003 and TEST-OPW-SEC-003: receipt to fulfilment in one business.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertAbsentKeys, assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Operating scenario', () => {
  const { api, db, setup, actor, balance, ledgerMismatches, post } =
    operatingApp();
  let op: Operating;
  let manager: Actor;
  let supervisor: Actor;
  let dispatcher: Actor;
  let cashier: Actor;
  /** Every mutation as sent, so it can be replayed. */
  const sent: {
    path: string;
    who: Actor;
    body: object;
    key: string;
    response: unknown;
  }[] = [];
  const ids = {} as { order: string; transfer: string; batch: string };

  const send = async (path: string, who: Actor, body: object = {}) => {
    const key = randomUUID();
    const response = assertStatus(await post(path, who, body, key), 201);
    sent.push({ path, who, body, key, response });
    return response;
  };

  const totals = async () => {
    const counts: Record<string, number> = {};
    for (const table of [
      'inventory_movements',
      'payments',
      'customer_ledger_entries',
      'incidents',
      'orders',
      'audit_events',
    ]) {
      const { rows } = await db.query(
        `SELECT count(*) FROM ${table} WHERE tenant_id = $1`,
        [op.owner.tenantId],
      );
      counts[table] = Number(rows[0]!.count);
    }
    const stock = await db.query(
      'SELECT department_id, item_id, quantity FROM inventory_balances WHERE tenant_id = $1 ORDER BY 1, 2',
      [op.owner.tenantId],
    );
    return { counts, stock: stock.rows };
  };

  beforeAll(async () => {
    op = await setup();
    manager = await actor(op, 'MANAGER', []);
    supervisor = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    cashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);

    await send('/procurement/receipts', manager, {
      supplierId: op.supplierId,
      departmentId: op.departments.store,
      supplierReference: 'INV-1',
      receivedOn: '2026-12-10',
      lines: [
        { itemId: op.items.flour, quantity: '50', unitCost: '900' },
        { itemId: op.items.sugar, quantity: '5', unitCost: '1100' },
      ],
    });
    const batch = await send('/production/batches', supervisor, {
      departmentId: op.departments.production,
      sourceDepartmentId: op.departments.store,
      materials: [
        { itemId: op.items.flour, quantity: '25' },
        { itemId: op.items.sugar, quantity: '2' },
      ],
      outputs: [
        { itemId: op.items.loaf, quantity: '48', expectedQuantity: '50' },
      ],
    });
    ids.batch = batch.id;
    expect(batch.transfer).toBeNull();
    ids.transfer = (
      await send(`/production/batches/${batch.id}/send`, supervisor, {})
    ).transfer.id;

    const pending = assertStatus(
      await api('get', '/transfers/pending', dispatcher),
      200,
    );
    await send(`/transfers/${ids.transfer}/accept`, dispatcher, {
      lines: [{ lineId: pending.data[0].lines[0].id, acceptedQuantity: '47' }],
      reason: 'One loaf crushed',
    });
    const order = await send('/orders', cashier, {
      departmentId: op.departments.reception,
      lines: [{ itemId: op.items.loaf, quantity: '3' }],
      customerId: op.customerId,
      tenders: [
        { tenderType: 'CASH', amount: '600' },
        { tenderType: 'TRANSFER', amount: '1200', bankReference: 'FT-100' },
        { tenderType: 'DEBT', amount: '1800' },
      ],
    });
    ids.order = order.id;
    expect(
      assertStatus(await api('get', '/fulfillment/queue', dispatcher), 200)
        .data,
    ).toEqual([]);
    await send(`/orders/${ids.order}/push`, cashier);
    await send(`/orders/${ids.order}/fulfill`, dispatcher);
  });

  it('TEST-OPW-E2E-001 leaves every ledger reconciled', async () => {
    expect(await balance(op, op.departments.store, op.items.flour)).toBe(
      '25.0000',
    );
    expect(await balance(op, op.departments.store, op.items.sugar)).toBe(
      '3.0000',
    );
    expect(await balance(op, op.departments.dispatch, op.items.loaf)).toBe(
      '44.0000',
    );
    expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);

    const ledger = assertStatus(
      await api('get', `/customers/${op.customerId}/ledger`, cashier),
      200,
    );
    expect(ledger.balance).toBe('1800.0000');

    const incidents = assertStatus(
      await api('get', '/incidents', manager),
      200,
    );
    expect(incidents.data.map((i: { type: string }) => i.type)).toEqual([
      'TRANSFER_DISCREPANCY',
      'YIELD_SHORTFALL',
    ]);

    const order = assertStatus(
      await api('get', `/orders/${ids.order}`, cashier),
      200,
    );
    expect(order).toMatchObject({
      status: 'FULFILLED',
      paymentStatus: 'CREDIT_OUTSTANDING',
      totalAmount: '3600.0000',
    });

    // The drawer receives cash only.
    const { rows } = await db.query(
      'SELECT tender_type, SUM(amount)::text AS total FROM payments WHERE tenant_id = $1 GROUP BY 1 ORDER BY 1',
      [op.owner.tenantId],
    );
    expect(rows).toEqual([
      { tender_type: 'CASH', total: '600.0000' },
      { tender_type: 'DEBT', total: '1800.0000' },
      { tender_type: 'TRANSFER', total: '1200.0000' },
    ]);
  });

  it('TEST-OPW-E2E-002 changes nothing when every request is replayed', async () => {
    const before = await totals();
    for (const request of sent) {
      const again = assertStatus(
        await post(request.path, request.who, request.body, request.key),
        201,
      );
      expect(again, request.path).toEqual(request.response);
    }
    expect(await totals()).toEqual(before);
  });

  it('TEST-OPW-E2E-003 / SEC-003 keeps money away from Production and Dispatch', async () => {
    const money =
      /amount|price|cost|tender|currency|payment|balanceAmount|creditCeiling|^total$|totalAmount|lineTotal|paidAmount/i;
    const reads: [Actor, string[]][] = [
      [
        supervisor,
        [
          '/production/batches',
          `/production/batches/${ids.batch}`,
          '/production/options',
          '/transfers/pending',
          '/inventory/balances',
        ],
      ],
      [
        dispatcher,
        [
          '/transfers/pending',
          '/fulfillment/queue',
          '/inventory/balances',
          '/inventory/availability',
          '/inventory/counts',
          '/orders',
        ],
      ],
    ];
    for (const [who, paths] of reads)
      for (const path of paths) {
        const body = assertStatus(await api('get', path, who), 200);
        assertAbsentKeys(body, money);
        expect(JSON.stringify(body), path).not.toMatch(
          /FT-100|INV-1|1200\.0000|900\.0000/,
        );
      }
    for (const request of sent.filter(
      (r) => r.who === supervisor || r.who === dispatcher,
    ))
      assertAbsentKeys(request.response, money);

    assertStatus(await api('get', `/orders/${ids.order}`, dispatcher), 403);
    assertStatus(await api('get', '/production/batches', cashier), 403);
    assertStatus(await api('get', '/inventory/balances', cashier), 403);
    assertStatus(await api('get', '/procurement/receipts', supervisor), 403);
  });
});
