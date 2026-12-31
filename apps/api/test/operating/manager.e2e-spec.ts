/**
 * @file TEST-W2R-MGR-001..: what the Manager area adds: money in and out, the roster, handovers,
 * purchasing totals, warning levels and incidents that name what went wrong.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const PERIOD = () =>
  `from=${encodeURIComponent(new Date(Date.now() - 3_600_000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 3_600_000).toISOString())}`;

describe('Manager workspace', () => {
  const { api, db, setup, actor, storeTeam, post } = operatingApp();
  let op: Operating;
  let other: Operating;
  let manager: Actor;
  let farManager: Actor;
  let storeB: string;
  let cashier: Actor;
  let nextCashier: Actor;
  let supervisor: Actor;
  let dispatcher: Actor;

  const get = async (path: string, who: object = manager, status = 200) =>
    assertStatus(await api('get', path, who as never), status);
  const send = async (
    path: string,
    body: object,
    who: object = manager,
    status = 201,
  ) => assertStatus(await post(path, who as never, body), status);
  const summary = () => get(`/finances/summary?${PERIOD()}`);
  const movements = (extra = '') =>
    get(`/finances/movements?${PERIOD()}&pageSize=100${extra}`);

  beforeAll(async () => {
    op = await setup();
    other = await setup();
    const team = await storeTeam(op);
    manager = team.manager;
    farManager = team.storeBManager;
    storeB = team.storeB;
    cashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    nextCashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    supervisor = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    await db.query(
      `UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'), '{operations}',
         '{"thresholds":{"expenseApprovalAmount":"1000"}}') WHERE id = $1`,
      [op.owner.tenantId],
    );
  });

  describe('TEST-W2R-MGR-001 finances', () => {
    const income = {
      category: 'SCRAP_SALES',
      method: 'CASH',
      amount: '8000',
      reason: 'Empty flour sacks',
      payer: 'Mama Tayo',
    };
    const store = () => op.departments.store;

    it('adds up payments, repayments, income and spending, and nothing else', async () => {
      await send(
        '/shifts/open',
        {
          departmentId: op.departments.reception,
          counts: [{ kind: 'CASH', counted: '5000' }],
        },
        cashier,
      );
      const order = await send(
        '/orders',
        {
          departmentId: op.departments.reception,
          customerId: op.customerId,
          lines: [{ itemId: op.items.loaf, quantity: '5' }],
        },
        cashier,
      );
      await send(
        `/orders/${order.id}/payments`,
        {
          tenders: [
            { tenderType: 'CASH', amount: '2000' },
            { tenderType: 'TRANSFER', amount: '1000', bankReference: 'T-1' },
            { tenderType: 'DEBT', amount: '3000' },
          ],
        },
        cashier,
      );
      await send(
        `/customers/${op.customerId}/repayments`,
        {
          departmentId: op.departments.reception,
          amount: '500',
          tenderType: 'CASH',
        },
        cashier,
      );
      const spend = (body: object, who: object = manager) =>
        send(
          '/expenses',
          { category: 'FUEL', reason: 'Generator diesel', ...body },
          who,
        );
      await spend({ departmentId: store(), amount: '700', method: 'TRANSFER' });
      // Above the limit, so it waits and counts towards nothing yet.
      const waiting = await spend(
        { departmentId: op.departments.reception, amount: '1500' },
        cashier,
      );
      expect(waiting.status).toBe('PENDING_APPROVAL');
      await send('/finances/income', { ...income, departmentId: store() });

      expect(await summary()).toMatchObject({
        orderPayments: '3000.0000',
        repayments: '500.0000',
        otherIncome: '8000.0000',
        paidOut: '700.0000',
        net: '10800.0000',
        awaitingApproval: '1500.0000',
        cashTrail: {
          openingFloat: '5000.0000',
          cashTaken: '2500.0000',
          paidOut: '0.0000',
          givenToSomeone: '0.0000',
          left: '7500.0000',
        },
      });
      const all = await movements();
      // What needs a decision comes first.
      expect(all.data[0]).toMatchObject({
        id: waiting.id,
        status: 'PENDING_APPROVAL',
      });
      expect(all.data).toHaveLength(6);
      expect(
        all.data.some((m: { amount: string }) => m.amount === '3000.0000'),
      ).toBe(false);
      const net = all.data
        .filter((m: { status: string }) => m.status === 'APPROVED')
        .reduce(
          (sum: number, m: { amount: string }) => sum + Number(m.amount),
          0,
        );
      expect(net).toBe(10_800);
      const sources = async (extra: string) =>
        (await movements(extra)).data
          .map((m: { source: string }) => m.source)
          .sort();
      expect(await sources('&direction=IN&method=TRANSFER')).toEqual(['ORDER']);
      expect(await sources('&direction=OUT')).toEqual(['SPENDING', 'SPENDING']);
    });

    it('records income once per key and refuses nonsense', async () => {
      const key = randomUUID();
      const body = { ...income, departmentId: store(), amount: '250' };
      const first = assertStatus(
        await post('/finances/income', manager, body, key),
        201,
      );
      const again = assertStatus(
        await post('/finances/income', manager, body, key),
        201,
      );
      expect(again.id).toBe(first.id);
      expect((await summary()).otherIncome).toBe('8250.0000');
      for (const bad of [
        { amount: '0' },
        { amount: '-5' },
        { amount: 'ten' },
        { reason: ' ' },
        { category: 'GIFT' },
        { method: 'DEBT' },
      ])
        await send('/finances/income', { ...body, ...bad }, manager, 400);

      const reverse = (status: number) =>
        send(
          `/finances/income/${first.id}/reverse`,
          { reason: 'Typed twice' },
          manager,
          status,
        );
      const undone = await reverse(201);
      expect(undone).toMatchObject({
        amount: '-250.0000',
        reversesReceiptId: first.id,
      });
      await reverse(409);
      // The record that takes it back says what it was, and why it went.
      const { data } = await movements();
      expect(
        data.find((row: { id: string }) => row.id === undone.id),
      ).toMatchObject({
        reversal: true,
        reason: income.reason,
        reversalReason: 'Typed twice',
      });
      await send(
        `/finances/income/${undone.id}/reverse`,
        { reason: 'No' },
        manager,
        409,
      );
      expect((await summary()).otherIncome).toBe('8000.0000');
    });

    it('reverses income once when two people try together', async () => {
      const made = await send('/finances/income', {
        ...income,
        departmentId: store(),
        amount: '90',
      });
      const results = await Promise.all(
        [1, 2].map(() =>
          post(`/finances/income/${made.id}/reverse`, manager, {
            reason: 'Mistake',
          }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('cannot be edited or deleted in the database', async () => {
      const { rows } = await db.query(
        'SELECT id FROM cash_receipts WHERE tenant_id = $1 LIMIT 1',
        [op.owner.tenantId],
      );
      await expect(
        db.query('UPDATE cash_receipts SET amount = 1 WHERE id = $1', [
          rows[0].id,
        ]),
      ).rejects.toThrow();
    });

    it('puts cash back when the recipient says it never came', async () => {
      const handed = await send(
        '/expenses',
        {
          departmentId: op.departments.reception,
          kind: 'HANDOVER',
          category: 'OTHER',
          amount: '2000',
          reason: 'Banking',
          recipientMembershipId: manager.membershipId,
        },
        cashier,
      );
      expect((await summary()).cashTrail).toMatchObject({
        givenToSomeone: '2000.0000',
        left: '5500.0000',
      });
      // Giving cash to a person is not spending.
      expect((await summary()).paidOut).toBe('700.0000');
      await send(
        `/expenses/${handed.id}/deny-receipt`,
        { note: 'Nothing in the envelope' },
        op.owner,
        403,
      );
      await send(`/expenses/${handed.id}/deny-receipt`, {
        note: 'Nothing in the envelope',
      });
      await send(`/expenses/${handed.id}/confirm-receipt`, {}, manager, 409);
      expect((await summary()).cashTrail).toMatchObject({
        givenToSomeone: '0.0000',
        left: '7500.0000',
      });
    });

    it('keeps branches and businesses apart', async () => {
      const far = await get(`/finances/summary?${PERIOD()}`, farManager);
      expect(far).toMatchObject({ net: '0.0000', cashTrail: null });
      await get(
        `/finances/summary?${PERIOD()}&branchId=${op.branchId}`,
        farManager,
        403,
      );
      await send(
        '/finances/income',
        { ...income, departmentId: store() },
        farManager,
        403,
      );
      const outside = await get(`/finances/movements?${PERIOD()}`, other.owner);
      expect(outside.data).toEqual([]);
    });
  });

  describe('TEST-W2R-MGR-002 roster', () => {
    const plan = (from: string, to = from, who: object = manager) =>
      get(`/shifts/assignments?from=${from}&to=${to}`, who);
    const assign = (
      membershipId: string,
      departmentId: string,
      dates: string[],
      slot = 'MORNING',
      status = 201,
    ) =>
      send(
        '/shifts/assignments',
        { membershipId, departmentId, dates, slot },
        manager,
        status,
      );

    it('lists only people who belong to the department', async () => {
      const names = async (departmentId: string) =>
        (await get(`/shifts/assignable?departmentId=${departmentId}`)).map(
          (p: { membershipId: string }) => p.membershipId,
        );
      expect((await names(op.departments.reception)).sort()).toEqual(
        [cashier.membershipId, nextCashier.membershipId].sort(),
      );
      // Managers run the store, whether or not they are listed in it.
      expect(await names(op.departments.store)).toContain(manager.membershipId);
      expect(await names(op.departments.store)).not.toContain(
        farManager.membershipId,
      );
      await assign(
        supervisor.membershipId,
        op.departments.reception,
        [day(1)],
        'MORNING',
        422,
      );
    });

    it('assigns several days, replaces a lead and keeps what was planned before', async () => {
      const reception = op.departments.reception;
      await assign(cashier.membershipId, reception, [day(1), day(2), day(1)]);
      expect(await plan(day(1), day(2))).toHaveLength(2);
      await assign(nextCashier.membershipId, reception, [day(1)]);
      const now = await plan(day(1));
      expect(now).toHaveLength(1);
      expect(now[0]).toMatchObject({
        membershipId: nextCashier.membershipId,
        slot: 'MORNING',
        date: day(1),
      });
      const { rows } = await db.query(
        'SELECT cancelled_at FROM shift_assignments WHERE department_id = $1 AND work_date = $2',
        [reception, day(1)],
      );
      expect(rows).toHaveLength(2);
    });

    it('never puts one person in two places at once', async () => {
      const second = assertStatus(
        await api('post', '/departments', op.owner).send({
          branchId: op.branchId,
          name: 'Drive-through',
          code: 'REC2',
          type: 'RECEPTION',
        }),
        201,
      ).id;
      await db.query(
        'INSERT INTO membership_departments (tenant_id, membership_id, department_id) VALUES ($1, $2, $3)',
        [op.owner.tenantId, cashier.membershipId, second],
      );
      const clash = await assign(
        cashier.membershipId,
        second,
        [day(3), day(2)],
        'MORNING',
        409,
      );
      expect(clash.code).toBe('SHIFT_ASSIGNMENT_CLASH');
      // All or nothing: the free day was not taken either.
      expect(await plan(day(3))).toEqual([]);
      await assign(cashier.membershipId, second, [day(2)], 'EVENING');
    });

    it('copies a day into empty slots only, and can be undone', async () => {
      await assign(cashier.membershipId, op.departments.reception, [day(4)]);
      await assign(supervisor.membershipId, op.departments.production, [
        day(4),
      ]);
      await assign(nextCashier.membershipId, op.departments.reception, [
        day(5),
      ]);
      const copied = await send('/shifts/assignments/copy', {
        from: day(4),
        to: day(5),
      });
      expect(
        copied.map((a: { membershipId: string }) => a.membershipId).sort(),
      ).toEqual([nextCashier.membershipId, supervisor.membershipId].sort());
      const row = copied.find(
        (a: { membershipId: string }) =>
          a.membershipId === supervisor.membershipId,
      );
      assertStatus(
        await api('delete', `/shifts/assignments/${row.id}`, farManager),
        404,
      );
      for (const _ of [1, 2])
        assertStatus(
          await api('delete', `/shifts/assignments/${row.id}`, manager),
          204,
        );
      expect(await plan(day(5))).toHaveLength(1);
    });

    it('refuses past days, bad days, and anyone but a manager or owner', async () => {
      const body = {
        membershipId: cashier.membershipId,
        departmentId: op.departments.reception,
        dates: [day(9)],
        slot: 'MORNING',
      };
      await send(
        '/shifts/assignments',
        { ...body, dates: [day(-3)] },
        manager,
        400,
      );
      await send(
        '/shifts/assignments',
        { ...body, dates: ['2026-02-31'] },
        manager,
        400,
      );
      await send(
        '/shifts/assignments',
        { ...body, slot: 'NIGHT' },
        manager,
        400,
      );
      for (const who of [cashier, supervisor, dispatcher])
        await send('/shifts/assignments', body, who, 403);
      await send('/shifts/assignments', body, farManager, 403);
      // Staff still see their own department's plan, and no other.
      const mine = await plan(day(1), day(5), supervisor);
      expect(
        mine.every(
          (a: { departmentId: string }) =>
            a.departmentId === op.departments.production,
        ),
      ).toBe(true);
      expect(mine).toHaveLength(1);
      expect(await plan(day(1), day(5), farManager)).toEqual([]);
    });

    it('shows who is on duty now', async () => {
      const duty = await get('/shifts/on-duty');
      const names = duty.map((d: { departmentId: string }) => d.departmentId);
      expect(names).toEqual(
        expect.arrayContaining(Object.values(op.departments)),
      );
      expect(names).not.toContain(storeB);
      const reception = duty.find(
        (d: { departmentId: string }) =>
          d.departmentId === op.departments.reception,
      );
      expect(reception.shift).toMatchObject({ status: 'OPEN' });
      expect(await get('/shifts/on-duty', dispatcher)).toHaveLength(1);
    });
  });

  describe('TEST-W2R-MGR-003 purchasing', () => {
    const order = (quantity: string, unit = '900') =>
      send('/procurement/purchase-orders', {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        expectedOn: day(2),
        lines: [{ itemId: op.items.flour, quantity, expectedUnitCost: unit }],
      });
    const deliver = (purchaseOrderId: string, quantity: string) =>
      send('/procurement/receipts', {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId,
        supplierReference: `INV-${quantity}`,
        receivedOn: day(0),
        lines: [{ itemId: op.items.flour, quantity, unitCost: '900' }],
      });
    const totals = (who: object = manager) =>
      get(
        `/procurement/purchase-orders/summary?from=${encodeURIComponent(new Date(Date.now() - 3_600_000).toISOString())}`,
        who,
      );

    it('says what was ordered, what came and what is still to come', async () => {
      const first = await order('400');
      expect(first).toMatchObject({
        supplierName: 'Mill Supplies',
        totalAmount: '360000.0000',
        lines: [{ itemName: 'Flour', uom: 'KILOGRAM' }],
      });
      const delivery = await deliver(first.id, '150');
      expect(delivery).toMatchObject({
        supplierName: 'Mill Supplies',
        purchaseOrderNumber: first.number,
        lines: [{ itemName: 'Flour' }],
      });
      expect(await totals()).toMatchObject({
        ordered: { count: 1, amount: '360000.0000' },
        delivered: { count: 1, amount: '135000.0000' },
        outstanding: { count: 1, amount: '225000.0000' },
        toCome: [
          {
            number: first.number,
            supplierName: 'Mill Supplies',
            itemName: 'Flour',
            quantity: '250.0000',
            expectedOn: day(2),
          },
        ],
      });
      expect((await totals(farManager)).toCome).toEqual([]);

      const cancelled = await send(
        `/procurement/purchase-orders/${first.id}/cancel`,
        { reason: 'Supplier is out', expectedVersion: 2 },
      );
      expect(cancelled.status).toBe('CANCELLED');
      expect((await totals()).outstanding).toEqual({
        count: 0,
        amount: '0.0000',
      });
      // Cancelling the rest leaves the delivery where it is, and nothing more can arrive on it.
      expect((await totals()).delivered.count).toBe(1);
      const late = await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        purchaseOrderId: first.id,
        supplierReference: 'LATE',
        receivedOn: day(0),
        lines: [{ itemId: op.items.flour, quantity: '1', unitCost: '900' }],
      });
      expect(late.body.code).toBe('PO_CLOSED');
    });

    it('finds deliveries by number, supplier or reference and can leave reversals out', async () => {
      const made = await deliver((await order('7')).id, '7');
      const find = async (query: string) =>
        (await get(`/procurement/receipts?${query}`)).data.map(
          (r: { id: string }) => r.id,
        );
      for (const term of [made.number, 'INV-7', 'mill'])
        expect(await find(`search=${encodeURIComponent(term)}`)).toContain(
          made.id,
        );
      expect(await find('search=%25')).toEqual([]);
      const back = await send(`/procurement/receipts/${made.id}/reverse`, {
        reason: 'Wrong flour',
      });
      expect(await find('')).toContain(back.id);
      expect(await find('deliveriesOnly=true')).not.toContain(back.id);
    });

    it('shows when each supplier last delivered', async () => {
      const { data } = await get('/suppliers?search=mill&sort=name&order=asc');
      expect(data[0]).toMatchObject({
        name: 'Mill Supplies',
        lastDeliveryOn: day(0),
      });
    });
  });

  describe('TEST-W2R-MGR-004 warning levels', () => {
    it('flags an item once stock falls to the level', async () => {
      const set = async (reorderLevel: unknown, status = 200) =>
        assertStatus(
          await api('patch', `/items/${op.items.flour}`, manager).send({
            reorderLevel,
          }),
          status,
        );
      const flour = async (query = '') =>
        (
          await get(
            `/inventory/balances?departmentId=${op.departments.store}${query}`,
          )
        ).data.find((b: { itemId: string }) => b.itemId === op.items.flour);
      expect(await flour()).toMatchObject({
        quantity: '150.0000',
        reorderLevel: null,
        low: false,
      });
      await set('149.5');
      expect((await flour()).low).toBe(false);
      expect(await flour('&low=true')).toBeUndefined();
      await set('150');
      expect(await flour('&low=true')).toMatchObject({
        low: true,
        reorderLevel: '150.0000',
      });
      await set('-1', 400);
      await set('lots', 400);
      await set(null);
      expect((await flour()).low).toBe(false);
      assertStatus(
        await api('patch', `/items/${op.items.flour}`, supervisor).send({
          reorderLevel: '1',
        }),
        403,
      );
    });
  });

  describe('TEST-W2R-MGR-005 incidents and handovers', () => {
    const incidents = async (query = '') =>
      (await get(`/incidents?pageSize=100${query}`)).data;

    it('tells the manager, not the lead, when an opening count is off', async () => {
      const opened = await send(
        '/shifts/open',
        {
          departmentId: op.departments.production,
          counts: [
            { kind: 'ITEM', itemId: op.items.flour, counted: '146' },
            { kind: 'ITEM', itemId: op.items.sugar, counted: '0' },
          ],
        },
        supervisor,
      );
      expect(JSON.stringify(opened)).not.toContain('150.0000');
      const [found, ...rest] = await incidents('&types=OPENING_DIFFERENCE');
      expect(rest).toEqual([]);
      expect(found).toMatchObject({
        subjectId: opened.id,
        severity: 'MEDIUM',
        departmentName: expect.any(String),
        countedByName: expect.stringContaining('PRODUCTION_SUPERVISOR'),
        lines: [
          {
            label: 'Flour',
            uom: 'KILOGRAM',
            expected: '150.0000',
            counted: '146.0000',
          },
        ],
      });
      await get('/incidents', supervisor, 403);
    });

    it('raises a short yield with who made it', async () => {
      const made = await send(
        '/production/batches',
        {
          departmentId: op.departments.production,
          sourceDepartmentId: op.departments.store,
          materials: [{ itemId: op.items.flour, quantity: '10' }],
          outputs: [
            { itemId: op.items.loaf, quantity: '80', expectedQuantity: '84' },
          ],
        },
        supervisor,
      );
      const [found] = await incidents('&types=YIELD_SHORTFALL');
      expect(found).toMatchObject({
        number: made.number,
        batchId: made.id,
        madeByName: expect.stringContaining('PRODUCTION_SUPERVISOR'),
        lines: [
          { label: 'Family Loaf', expected: '84.0000', counted: '80.0000' },
        ],
      });
    });

    it('keeps a closed shift with both names, and raises its difference once', async () => {
      const live = await get(
        `/shifts/current?departmentId=${op.departments.reception}`,
        cashier,
      );
      const drafted = await send(
        `/shifts/${live.id}/draft-handover`,
        {
          expectedVersion: live.version,
          counts: [{ kind: 'CASH', counted: '7400' }],
          explanation: 'Wrong change given',
        },
        cashier,
      );
      const none = await incidents('&types=SHIFT_DIFFERENCE');
      expect(none).toEqual([]);
      // With nobody else on the desk, the manager counts and accepts.
      await send(`/shifts/${live.id}/co-sign`, {
        decision: 'CO_SIGNED',
        cashCounted: '7400',
        expectedVersion: drafted.version,
      });
      const found = await incidents('&types=SHIFT_DIFFERENCE,YIELD_SHORTFALL');
      expect(found).toHaveLength(2);
      expect(found[0]).toMatchObject({
        type: 'SHIFT_DIFFERENCE',
        subjectId: live.id,
        reason: 'Wrong change given',
        countedByName: live.openedByName,
        lines: [
          {
            itemId: null,
            label: 'Cash',
            expected: '7500.0000',
            counted: '7400.0000',
          },
        ],
      });

      const { data } = await get(
        `/shifts/handovers?departmentId=${op.departments.reception}`,
      );
      expect(data).toHaveLength(1);
      expect(data[0]).toMatchObject({
        shiftId: live.id,
        handedOverByName: live.openedByName,
        acceptedByName: expect.stringContaining('MANAGER'),
        explanation: 'Wrong change given',
        lines: [{ kind: 'CASH', expected: '7500.0000', variance: '-100.0000' }],
      });
      // Other departments, branches and businesses see none of it.
      for (const who of [supervisor, dispatcher, farManager, other.owner])
        expect((await get('/shifts/handovers', who)).data).toEqual([]);
      const later = encodeURIComponent(
        new Date(Date.now() + 60_000).toISOString(),
      );
      expect((await get(`/shifts/handovers?from=${later}`)).data).toEqual([]);
      expect(await incidents(`&from=${later}`)).toEqual([]);
    });
  });

  it('TEST-W2R-MGR-006 logs name the department and filter by it', async () => {
    const all = (await get('/activity?limit=100')).data;
    expect(
      new Set(all.map((a: { departmentName: string }) => a.departmentName))
        .size,
    ).toBeGreaterThanOrEqual(3);
    const income = all.find(
      (a: { type: string }) => a.type === 'INCOME_RECORDED',
    );
    expect(income.detail).toBe('Empty flour sacks, from Mama Tayo');
    const store = (
      await get(`/activity?limit=100&departmentId=${op.departments.store}`)
    ).data;
    expect(store.map((a: { type: string }) => a.type)).toEqual(
      expect.arrayContaining([
        'INCOME_RECORDED',
        'INCOME_REVERSED',
        'RECEIPT_POSTED',
        'PO_CANCELLED',
      ]),
    );
    expect(
      store.some((a: { type: string }) => a.type === 'PAYMENT_TAKEN'),
    ).toBe(false);
    expect(
      store.find((a: { type: string }) => a.type === 'RECEIPT_POSTED').detail,
    ).toMatch(/^\d+ Flour from Mill Supplies$/);
    // Asking for a department outside your own returns nothing.
    expect(
      (await get(`/activity?departmentId=${op.departments.store}`, dispatcher))
        .data,
    ).toEqual([]);
    const before = encodeURIComponent(
      new Date(Date.now() - 3_600_000).toISOString(),
    );
    expect((await get(`/activity?to=${before}`)).data).toEqual([]);
  });
});
