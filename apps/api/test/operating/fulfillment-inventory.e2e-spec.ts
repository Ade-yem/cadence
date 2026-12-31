/**
 * @file TEST-OPW-FUL-001..007, TEST-OPW-CNT-001..002, TEST-OPW-LED-011..012.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  assertAbsentKeys,
  assertStatus,
  setPlan,
} from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

const MONEY =
  /amount|price|cost|^total$|totalAmount|lineTotal|paidAmount|tender|currency|balance|phone|email|payment/i;

describe('Push, fulfilment and stock control', () => {
  const {
    api,
    db,
    setup,
    actor,
    addDepartment,
    balance,
    ledgerMismatches,
    post,
    audit,
  } = operatingApp();
  let op: Operating;
  let cashier: Actor;
  let dispatcher: Actor;
  let manager: Actor;
  let supervisor: Actor;

  /** Puts `loaves` into the Dispatch department through production and acceptance. */
  const stockLoaves = async (target: Operating, loaves: string) => {
    assertStatus(
      await post('/procurement/receipts', target.owner, {
        supplierId: target.supplierId,
        departmentId: target.departments.store,
        supplierReference: randomUUID(),
        receivedOn: '2026-12-10',
        lines: [{ itemId: target.items.flour, quantity: '100', unitCost: '1' }],
      }),
      201,
    );
    const recorded = assertStatus(
      await post('/production/batches', target.owner, {
        departmentId: target.departments.production,
        sourceDepartmentId: target.departments.store,
        materials: [{ itemId: target.items.flour, quantity: '1' }],
        outputs: [{ itemId: target.items.loaf, quantity: loaves }],
      }),
      201,
    );
    const batch = assertStatus(
      await post(`/production/batches/${recorded.id}/send`, target.owner, {}),
      201,
    );
    const pending = assertStatus(
      await api('get', '/transfers/pending?pageSize=100', target.owner),
      200,
    );
    const transfer = pending.data.find(
      (t: { id: string }) => t.id === batch.transfer.id,
    );
    assertStatus(
      await post(`/transfers/${transfer.id}/accept`, target.owner, {
        lines: [{ lineId: transfer.lines[0].id, acceptedQuantity: loaves }],
      }),
      201,
    );
  };

  beforeAll(async () => {
    op = await setup();
    await stockLoaves(op, '100');
    cashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    manager = await actor(op, 'MANAGER', []);
    supervisor = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
  });

  const order = async (quantity = '3', paid = true) =>
    assertStatus(
      await post('/orders', cashier, {
        departmentId: op.departments.reception,
        lines: [{ itemId: op.items.loaf, quantity }],
        ...(paid
          ? {
              tenders: [
                { tenderType: 'CASH', amount: String(Number(quantity) * 1200) },
              ],
            }
          : {}),
      }),
      201,
    );
  const push = (
    id: string,
    body: object = {},
    who: Actor = cashier,
    key?: string,
  ) => post(`/orders/${id}/push`, who, body, key);
  const pushed = async (quantity = '3') => {
    const created = await order(quantity);
    assertStatus(await push(created.id), 201);
    return created as { id: string; number: string };
  };
  const fulfil = (
    id: string,
    who: Actor = dispatcher,
    key?: string,
    body: object = {},
  ) => post(`/orders/${id}/fulfill`, who, body, key);
  const queue = async (who: Actor = dispatcher) =>
    assertStatus(await api('get', '/fulfillment/queue?pageSize=100', who), 200)
      .data as { id: string; status: string }[];
  const inQueue = async (id: string, who: Actor = dispatcher) =>
    (await queue(who)).some((o) => o.id === id);
  const loaves = () => balance(op, op.departments.dispatch, op.items.loaf);
  const status = async (id: string) =>
    (await db.query('SELECT status FROM orders WHERE id = $1', [id])).rows[0]
      .status;

  describe('TEST-OPW-FUL-001/002 push', () => {
    it('keeps unpushed orders out of the queue', async () => {
      const settled = await order();
      const unpaid = await order('1', false);
      expect(await inQueue(settled.id)).toBe(false);
      expect(await inQueue(unpaid.id)).toBe(false);
    });

    it('shows a pushed order to its dispatch department, oldest first', async () => {
      const first = await pushed('1');
      const second = await pushed('1');
      const ids = (await queue()).map((o) => o.id);
      expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));
      const view = assertStatus(
        await api('get', `/orders/${first.id}`, cashier),
        200,
      );
      expect(view).toMatchObject({
        status: 'PUSHED',
        dispatchDepartmentId: op.departments.dispatch,
      });
      expect(view.pushedAt).toBeTruthy();
      await audit(op.owner, 'order:push', first.id);
      assertStatus(await push(first.id), 409, 'INVALID_STATUS_TRANSITION');
    });

    it('refuses to push an unpaid walk-in order or cancel a pushed one', async () => {
      const unpaid = await order('1', false);
      assertStatus(await push(unpaid.id), 409, 'INVALID_STATUS_TRANSITION');
      const sent = await pushed('1');
      assertStatus(
        await post(`/orders/${sent.id}/cancel`, cashier, { reason: 'x' }),
        409,
        'INVALID_STATUS_TRANSITION',
      );
    });

    it('asks which dispatch department when there are two', async () => {
      const fresh = await setup();
      const second = await addDepartment(fresh, 'DISPATCH', 'DISP2');
      const freshCashier = await actor(fresh, 'RECEPTIONIST', [
        fresh.departments.reception,
      ]);
      const created = assertStatus(
        await post('/orders', freshCashier, {
          departmentId: fresh.departments.reception,
          lines: [{ itemId: fresh.items.loaf, quantity: '1' }],
          tenders: [{ tenderType: 'CASH', amount: '1200' }],
        }),
        201,
      );
      const choices = assertStatus(
        await api('get', '/orders/dispatch-departments', fresh.owner),
        200,
      );
      expect(choices.map((d: { id: string }) => d.id).sort()).toEqual(
        [fresh.departments.dispatch, second].sort(),
      );
      assertStatus(
        await push(created.id, {}, fresh.owner as unknown as Actor),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(
        await push(
          created.id,
          { dispatchDepartmentId: fresh.departments.store },
          fresh.owner as unknown as Actor,
        ),
        422,
        'LOCATION_INVALID',
      );
      assertStatus(
        await push(
          created.id,
          { dispatchDepartmentId: second },
          fresh.owner as unknown as Actor,
        ),
        201,
      );
    });

    it('is Reception’s action', async () => {
      const created = await order();
      assertStatus(await push(created.id, {}, dispatcher), 403);
      assertStatus(await push(created.id, {}, supervisor), 403);
    });
  });

  describe('TEST-OPW-FUL-003 queue content', () => {
    it('carries quantities and a name, never money or contacts', async () => {
      const sent = await pushed('2');
      const rows = await queue();
      assertAbsentKeys(rows, MONEY);
      expect(rows.find((o) => o.id === sent.id)).toMatchObject({
        number: sent.number,
        customerName: null,
        items: [
          {
            name: 'Family Loaf',
            uom: 'EACH',
            quantity: '2.0000',
            onHand: await loaves(),
          },
        ],
      });
    });
  });

  describe('TEST-W2R-DSP-002 what Dispatch did', () => {
    it('counts what was accepted and fulfilled, and what waits', async () => {
      const fresh = await setup();
      const officer = await actor(fresh, 'DISPATCH_OFFICER', [
        fresh.departments.dispatch,
      ]);
      const till = await actor(fresh, 'RECEPTIONIST', [
        fresh.departments.reception,
      ]);
      const from = new Date(Date.now() - 1000).toISOString();
      const summary = async (query = `?from=${from}`) =>
        assertStatus(
          await api('get', `/fulfillment/summary${query}`, officer),
          200,
        );
      await stockLoaves(fresh, '10');
      const sent: string[] = [];
      for (let n = 0; n < 2; n += 1) {
        const created = assertStatus(
          await post('/orders', till, {
            departmentId: fresh.departments.reception,
            lines: [{ itemId: fresh.items.loaf, quantity: '1' }],
            tenders: [{ tenderType: 'CASH', amount: '1200' }],
          }),
          201,
        );
        assertStatus(await push(created.id, {}, till), 201);
        sent.push(created.id);
      }
      assertStatus(await fulfil(sent[0]!, officer), 201);
      expect(await summary()).toEqual({
        batchesAccepted: 1,
        ordersFulfilled: 1,
        ordersWaiting: 1,
      });
      // What still waits does not depend on when the shift started.
      const later = new Date(Date.now() + 60_000).toISOString();
      expect(await summary(`?from=${later}`)).toEqual({
        batchesAccepted: 0,
        ordersFulfilled: 0,
        ordersWaiting: 1,
      });
      expect(await summary(`?departmentId=${op.departments.dispatch}`)).toEqual(
        { batchesAccepted: 0, ordersFulfilled: 0, ordersWaiting: 0 },
      );
    });

    it('says when an order was already fulfilled', async () => {
      const sent = await pushed('1');
      assertStatus(await fulfil(sent.id), 201);
      const again = await fulfil(sent.id);
      assertStatus(again, 409, 'INVALID_STATUS_TRANSITION');
      expect(again.body.message).toMatch(/already fulfilled/);
    });
  });

  describe('TEST-W2R-DSP-003 stock and its history', () => {
    const history = (query: string, who: Actor = dispatcher) =>
      api('get', `/inventory/history?${query}`, who);
    const ofLoaves = () =>
      `departmentId=${op.departments.dispatch}&itemId=${op.items.loaf}`;

    it('says what last changed each product, and finds one by name', async () => {
      const sent = await pushed('1');
      assertStatus(await fulfil(sent.id), 201);
      const find = async (search: string) =>
        assertStatus(
          await api('get', `/inventory/balances?search=${search}`, dispatcher),
          200,
        ).data;
      expect(await find('family')).toMatchObject([
        {
          itemName: 'Family Loaf',
          lastChange: {
            movementType: 'FULFILLMENT',
            sourceNumber: sent.number,
          },
        },
      ]);
      expect(await find('%25')).toEqual([]);
    });

    it('lists every movement with what was left, page by page', async () => {
      const rows: { quantityDelta: string; balance: string }[] = [];
      let cursor = '';
      do {
        const page = assertStatus(
          await history(`${ofLoaves()}&limit=2${cursor}`),
          200,
        );
        rows.push(...page.data);
        cursor = page.page.nextCursor ? `&cursor=${page.page.nextCursor}` : '';
      } while (cursor);
      expect(rows.length).toBeGreaterThan(2);
      expect(rows[0]!.balance).toBe(await loaves());
      rows.forEach((row, n) => {
        const before = Number(rows[n + 1]?.balance ?? 0);
        expect(Number(row.balance)).toBe(before + Number(row.quantityDelta));
      });
      expect(rows[0]).toMatchObject({
        sourceNumber: expect.any(String),
        createdByName: expect.any(String),
      });
      assertAbsentKeys(rows, /amount|price|cost|value|currency/i);
    });

    it('stays inside the officer’s department and finished goods', async () => {
      assertStatus(
        await history(
          `departmentId=${op.departments.store}&itemId=${op.items.loaf}`,
        ),
        403,
        'SCOPE_FORBIDDEN',
      );
      assertStatus(
        await history(
          `departmentId=${op.departments.dispatch}&itemId=${op.items.flour}`,
        ),
        403,
        'SCOPE_FORBIDDEN',
      );
      assertStatus(
        await history(
          `departmentId=${op.departments.dispatch}&itemId=${randomUUID()}`,
        ),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(await history('itemId=nope'), 400, 'VALIDATION_FAILED');
      assertStatus(await history(ofLoaves(), supervisor), 403);
      assertStatus(await history(ofLoaves(), cashier), 403);
    });
  });

  describe('TEST-W2R-DSP-004 logs', () => {
    it('gives Dispatch its own records and no money', async () => {
      await stockLoaves(op, '5');
      const sent = await pushed('2');
      assertStatus(await fulfil(sent.id), 201);
      const logs = async (who: Actor) =>
        assertStatus(await api('get', '/activity?limit=100', who), 200)
          .data as { type: string; title: string; detail?: string }[];
      const mine = await logs(dispatcher);
      expect(mine).toContainEqual(
        expect.objectContaining({
          type: 'ORDER_FULFILLED',
          title: `${sent.number} fulfilled`,
          detail: '2 Family Loaf, Walk-in customer',
        }),
      );
      expect(mine).toContainEqual(
        expect.objectContaining({
          type: 'TRANSFER_ACCEPTED',
          title: expect.stringMatching(/^TRF-\d+ accepted$/),
          detail: '5 Family Loaf',
        }),
      );
      for (const entry of mine) {
        expect(entry).not.toHaveProperty('amount');
        expect(entry).not.toHaveProperty('currency');
        expect(entry.type).not.toMatch(/CASH|PAYMENT|ORDER_TAKEN/);
      }
      for (const who of [cashier, supervisor])
        expect((await logs(who)).map((entry) => entry.type)).not.toContain(
          'ORDER_FULFILLED',
        );
    });
  });

  describe('TEST-OPW-FUL-004..007 fulfilment', () => {
    it('takes the stock and records who, when and where', async () => {
      const before = Number(await loaves());
      const sent = await pushed('3');
      const result = assertStatus(
        await fulfil(sent.id, dispatcher, undefined, { deviceId: 'tablet-1' }),
        201,
      );
      expect(result.status).toBe('FULFILLED');
      assertAbsentKeys(result, MONEY);
      expect(Number(await loaves())).toBe(before - 3);
      const { rows } = await db.query(
        'SELECT fulfilled_by_membership_id, fulfilled_at, fulfilled_device_id FROM orders WHERE id = $1',
        [sent.id],
      );
      expect(rows[0]).toMatchObject({
        fulfilled_by_membership_id: dispatcher.membershipId,
        fulfilled_device_id: 'tablet-1',
      });
      expect(rows[0].fulfilled_at).toBeTruthy();
      expect(await inQueue(sent.id)).toBe(false);
      await audit(op.owner, 'order:fulfill', sent.id);
      expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
    });

    it('refuses when there is not enough stock and leaves the order pushed', async () => {
      const sent = await pushed(String(Number(await loaves()) + 1));
      const before = await loaves();
      assertStatus(await fulfil(sent.id), 409, 'STOCK_INSUFFICIENT');
      expect(await status(sent.id)).toBe('PUSHED');
      expect(await loaves()).toBe(before);
    });

    it('deducts once across retries and simultaneous requests', async () => {
      const sent = await pushed('2');
      const before = Number(await loaves());
      const second = await actor(op, 'DISPATCH_OFFICER', [
        op.departments.dispatch,
      ]);
      const results = await Promise.all([
        fulfil(sent.id),
        fulfil(sent.id, second),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(Number(await loaves())).toBe(before - 2);

      const again = await pushed('1');
      const key = randomUUID();
      const first = assertStatus(await fulfil(again.id, dispatcher, key), 201);
      expect(
        assertStatus(await fulfil(again.id, dispatcher, key), 201),
      ).toEqual(first);
      expect(Number(await loaves())).toBe(before - 3);
    });

    it('rejects a second dispatch department and an unpushed order', async () => {
      const sent = await pushed('1');
      const other = await actor(op, 'DISPATCH_OFFICER', [
        await addDepartment(op, 'DISPATCH', 'DISP9'),
      ]);
      assertStatus(await fulfil(sent.id, other), 403, 'SCOPE_FORBIDDEN');
      expect(await inQueue(sent.id, other)).toBe(false);
      const settled = await order('1');
      assertStatus(await fulfil(settled.id), 409, 'INVALID_STATUS_TRANSITION');
      assertStatus(await fulfil(sent.id, cashier), 403);
      assertStatus(await api('get', '/fulfillment/queue', cashier), 403);
      assertStatus(await fulfil(randomUUID()), 404);
    });
  });

  describe('TEST-OPW-CNT-001 counts', () => {
    const count = (
      lines: object[],
      who: Actor = dispatcher,
      departmentId = op.departments.dispatch,
    ) => post('/inventory/counts', who, { departmentId, lines });

    it('stores what was expected and the variance, moving nothing', async () => {
      const before = await loaves();
      const movements = (
        await db.query(
          'SELECT count(*) FROM inventory_movements WHERE tenant_id = $1',
          [op.owner.tenantId],
        )
      ).rows[0].count;
      const result = assertStatus(
        await count([
          {
            itemId: op.items.loaf,
            countedQuantity: String(Number(before) - 2),
          },
        ]),
        201,
      );
      expect(result).toMatchObject({
        number: expect.stringMatching(/^CNT-/),
        shiftId: null,
      });
      expect(result.lines[0]).toMatchObject({
        expectedQuantity: before,
        varianceQuantity: '-2.0000',
      });
      expect(await loaves()).toBe(before);
      expect(
        (
          await db.query(
            'SELECT count(*) FROM inventory_movements WHERE tenant_id = $1',
            [op.owner.tenantId],
          )
        ).rows[0].count,
      ).toBe(movements);
      assertAbsentKeys(result, /amount|price|cost|currency/i);
      const list = assertStatus(
        await api('get', '/inventory/counts', dispatcher),
        200,
      );
      expect(list.data.some((c: { id: string }) => c.id === result.id)).toBe(
        true,
      );
    });

    it('expects zero for an item never stocked', async () => {
      const result = assertStatus(
        await count([{ itemId: op.items.sugar, countedQuantity: '0' }]),
        201,
      );
      expect(result.lines[0]).toMatchObject({
        expectedQuantity: '0.0000',
        varianceQuantity: '0.0000',
      });
    });

    it.each([
      ['no lines', []],
      ['a negative count', [{ itemId: 'loaf', countedQuantity: '-1' }]],
      ['a fraction of a loaf', [{ itemId: 'loaf', countedQuantity: '1.5' }]],
      [
        'a repeated item',
        [
          { itemId: 'loaf', countedQuantity: '1' },
          { itemId: 'loaf', countedQuantity: '2' },
        ],
      ],
      ['an unknown item', [{ itemId: randomUUID(), countedQuantity: '1' }]],
    ])('rejects %s', async (_n, lines) => {
      const resolved = lines.map((l) => ({
        ...l,
        itemId: l.itemId === 'loaf' ? op.items.loaf : l.itemId,
      }));
      assertStatus(await count(resolved), 400, 'VALIDATION_FAILED');
    });

    it('is limited to the officer’s department', async () => {
      assertStatus(
        await count(
          [{ itemId: op.items.flour, countedQuantity: '1' }],
          dispatcher,
          op.departments.store,
        ),
        403,
        'SCOPE_FORBIDDEN',
      );
      assertStatus(
        await count([{ itemId: op.items.loaf, countedQuantity: '1' }], cashier),
        403,
      );
    });
  });

  describe('TEST-OPW-CNT-002 adjustments', () => {
    const adjust = (
      quantity: string,
      who: Actor = manager,
      patch: object = {},
      key?: string,
    ) =>
      post(
        '/inventory/adjustments',
        who,
        {
          departmentId: op.departments.dispatch,
          itemId: op.items.loaf,
          quantity,
          reason: 'Count correction',
          ...patch,
        },
        key,
      );

    it('posts a linked movement in either direction', async () => {
      const before = Number(await loaves());
      const counted = assertStatus(
        await post('/inventory/counts', dispatcher, {
          departmentId: op.departments.dispatch,
          lines: [
            { itemId: op.items.loaf, countedQuantity: String(before - 2) },
          ],
        }),
        201,
      );
      const result = assertStatus(
        await adjust('-2', manager, { countId: counted.id }),
        201,
      );
      expect(result).toMatchObject({
        number: expect.stringMatching(/^ADJ-/),
        quantity: '-2.0000',
        countId: counted.id,
      });
      expect(Number(await loaves())).toBe(before - 2);
      assertStatus(await adjust('2'), 201);
      expect(Number(await loaves())).toBe(before);
      await audit(op.owner, 'inventory:adjust', result.id);
      expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
    });

    it('cannot take stock below zero', async () => {
      assertStatus(await adjust('-999999'), 409, 'STOCK_INSUFFICIENT');
    });

    it('rejects a zero, a missing reason and a count from elsewhere', async () => {
      assertStatus(await adjust('0'), 400, 'VALIDATION_FAILED');
      assertStatus(
        await adjust('1', manager, { reason: ' ' }),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(
        await adjust('1', manager, { countId: randomUUID() }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('is applied once per key and is a manager’s action', async () => {
      const before = Number(await loaves());
      const key = randomUUID();
      assertStatus(await adjust('1', manager, {}, key), 201);
      assertStatus(await adjust('1', manager, {}, key), 201);
      expect(Number(await loaves())).toBe(before + 1);
      assertStatus(await adjust('1', dispatcher), 403);
    });
  });

  describe('TEST-OPW-LED-011 balances and movements', () => {
    const balances = async (who: Actor, query = '') =>
      assertStatus(
        await api('get', `/inventory/balances?pageSize=100${query}`, who),
        200,
      );

    it('shows each role its own kind of stock, without values', async () => {
      const raw = await balances(supervisor);
      expect(raw.data.length).toBeGreaterThan(0);
      expect(
        raw.data.every(
          (b: { itemType: string }) => b.itemType === 'RAW_MATERIAL',
        ),
      ).toBe(true);
      const finished = await balances(dispatcher);
      expect(
        finished.data.every(
          (b: { itemType: string; departmentId: string }) =>
            b.itemType === 'FINISHED_GOOD' &&
            b.departmentId === op.departments.dispatch,
        ),
      ).toBe(true);
      for (const body of [raw, finished])
        assertAbsentKeys(body, /amount|price|cost|value|currency/i);
      const all = await balances(manager);
      expect(
        new Set(all.data.map((b: { itemType: string }) => b.itemType)).size,
      ).toBe(2);
      assertStatus(await api('get', '/inventory/balances', cashier), 403);
    });

    it('filters by department and type', async () => {
      const result = await balances(
        manager,
        `&departmentId=${op.departments.store}&itemType=RAW_MATERIAL`,
      );
      expect(
        result.data.every(
          (b: { departmentId: string }) =>
            b.departmentId === op.departments.store,
        ),
      ).toBe(true);
      const none = await balances(dispatcher, '&itemType=RAW_MATERIAL');
      expect(none.data).toEqual([]);
    });

    it('pages movement history for managers only', async () => {
      const first = assertStatus(
        await api('get', '/inventory/movements?limit=2', manager),
        200,
      );
      expect(first.data).toHaveLength(2);
      const second = assertStatus(
        await api(
          'get',
          `/inventory/movements?limit=2&cursor=${first.page.nextCursor}`,
          manager,
        ),
        200,
      );
      expect(second.data[0].id).not.toBe(first.data[0].id);
      expect(first.data[0].createdAt >= second.data[0].createdAt).toBe(true);
      const item = assertStatus(
        await api(
          'get',
          `/inventory/movements?itemId=${op.items.loaf}&limit=100`,
          manager,
        ),
        200,
      );
      expect(
        item.data.every((m: { itemId: string }) => m.itemId === op.items.loaf),
      ).toBe(true);
      assertStatus(await api('get', '/inventory/movements', dispatcher), 403);
      assertStatus(
        await api('get', '/inventory/movements?cursor=bad', manager),
        400,
      );
    });
  });

  describe('TEST-OPW-LED-012 availability for Reception', () => {
    it('shows finished stock in Dispatch as quantities only', async () => {
      const view = assertStatus(
        await api('get', '/inventory/availability', cashier),
        200,
      );
      expect(view.departments.map((d: { id: string }) => d.id)).toContain(
        op.departments.dispatch,
      );
      const loaf = view.items.find(
        (i: { itemId: string; departmentId: string }) =>
          i.itemId === op.items.loaf &&
          i.departmentId === op.departments.dispatch,
      );
      expect(loaf).toMatchObject({
        name: 'Family Loaf',
        uom: 'EACH',
        quantity: await loaves(),
      });
      expect(
        view.items.every((i: { itemId: string }) => i.itemId === op.items.loaf),
      ).toBe(true);
      assertAbsentKeys(view, /amount|price|cost|value|currency/i);
      assertStatus(
        await api('get', '/inventory/availability', supervisor),
        403,
      );
    });

    it('excludes other branches and follows the plan', async () => {
      const outsider = await actor(op, 'RECEPTIONIST', [
        op.departments.reception,
      ]);
      await db.query(
        'DELETE FROM membership_branches WHERE membership_id = $1',
        [outsider.membershipId],
      );
      const view = assertStatus(
        await api('get', '/inventory/availability', outsider),
        200,
      );
      expect(view).toEqual({ departments: [], items: [] });

      const fresh = await setup();
      const freshCashier = await actor(fresh, 'RECEPTIONIST', [
        fresh.departments.reception,
      ]);
      await setPlan(db, fresh.owner.tenantId, { enabledModules: ['payments'] });
      assertStatus(
        await api('get', '/inventory/availability', fresh.owner),
        403,
      );
      assertStatus(
        await post('/orders', freshCashier, {
          departmentId: fresh.departments.reception,
          lines: [{ itemId: fresh.items.loaf, quantity: '1' }],
        }),
        403,
      );
    });
  });
});
