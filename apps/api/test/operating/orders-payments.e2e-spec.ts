/**
 * @file TEST-OPW-ORD-001..005 and TEST-OPW-CRD-001..006.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Orders, payments and customer credit', () => {
  const { api, db, setup, actor, post, audit } = operatingApp();
  let op: Operating;
  let cashier: Actor;
  let manager: Actor;
  let dispatcher: Actor;
  let supervisor: Actor;

  beforeAll(async () => {
    op = await setup();
    cashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    manager = await actor(op, 'MANAGER', []);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    supervisor = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
  });

  const newCustomer = async (ceiling = '5000', target: Operating = op) => {
    const c = assertStatus(
      await api('post', '/customers', target.owner).send({
        displayName: `C ${randomUUID()}`,
      }),
      201,
    );
    await db.query('UPDATE customers SET credit_ceiling = $2 WHERE id = $1', [
      c.id,
      ceiling,
    ]);
    return c.id as string;
  };
  const cash = (amount: string) => ({ tenderType: 'CASH', amount });
  const transfer = (amount: string, bankReference = 'TRX-1') => ({
    tenderType: 'TRANSFER',
    amount,
    bankReference,
  });
  const debt = (amount: string) => ({ tenderType: 'DEBT', amount });
  const orderBody = (patch: object = {}) => ({
    departmentId: op.departments.reception,
    lines: [{ itemId: op.items.loaf, quantity: '3' }],
    ...patch,
  });
  const place = (patch: object = {}, who: Actor = cashier, key?: string) =>
    post('/orders', who, orderBody(patch), key);
  const ordered = async (patch: object = {}) =>
    assertStatus(await place(patch), 201);
  const pay = (
    id: string,
    tenders: object[],
    who: Actor = cashier,
    key?: string,
  ) => post(`/orders/${id}/payments`, who, { tenders }, key);
  const cancel = (
    id: string,
    who: Actor = cashier,
    reason = 'Customer changed mind',
  ) => post(`/orders/${id}/cancel`, who, { reason });
  const count = async (table: string) =>
    Number(
      (
        await db.query(`SELECT count(*) FROM ${table} WHERE tenant_id = $1`, [
          op.owner.tenantId,
        ])
      ).rows[0].count,
    );
  const owed = async (customerId: string) =>
    Number(
      (
        await db.query(
          'SELECT COALESCE(SUM(amount), 0) AS total FROM customer_ledger_entries WHERE customer_id = $1',
          [customerId],
        )
      ).rows[0].total,
    );
  const snapshot = async () => ({
    orders: await count('orders'),
    payments: await count('payments'),
    ledger: await count('customer_ledger_entries'),
  });

  describe('Order status filter', () => {
    let local: Operating;
    let remote: Operating;
    let fulfilled: string[];
    let pushed: string;
    let remoteFulfilled: string;

    beforeAll(async () => {
      local = await setup();
      remote = await setup();
      const create = async (target: Operating, status: string) => {
        const taker = await actor(target, 'RECEPTIONIST', [
          target.departments.reception,
        ]);
        const order = assertStatus(
          await post('/orders', taker, {
            departmentId: target.departments.reception,
            lines: [{ itemId: target.items.loaf, quantity: '1' }],
          }),
          201,
        );
        // Set the read-fixture status directly; fulfillment transitions have their own suite.
        await db.query('UPDATE orders SET status = $2 WHERE id = $1', [
          order.id,
          status,
        ]);
        return order.id as string;
      };
      fulfilled = [
        await create(local, 'FULFILLED'),
        await create(local, 'FULFILLED'),
      ];
      pushed = await create(local, 'PUSHED');
      await create(local, 'PAID_PENDING_DISPATCH');
      await create(local, 'PENDING_SETTLEMENT');
      remoteFulfilled = await create(remote, 'FULFILLED');
    });

    it('TEST-W2C-ORD-001 filters rows and totals before paging', async () => {
      const first = assertStatus(
        await api('get', '/orders?status=FULFILLED&pageSize=1', local.owner),
        200,
      );
      const second = assertStatus(
        await api(
          'get',
          '/orders?status=FULFILLED&pageSize=1&page=2',
          local.owner,
        ),
        200,
      );
      expect(first.page).toMatchObject({ totalRecords: 2, totalPages: 2 });
      expect(second.page.totalRecords).toBe(2);
      expect([first.data[0].id, second.data[0].id]).toEqual(
        expect.arrayContaining(fulfilled),
      );
    });

    it.each(['status=PUSHED,FULFILLED', 'status=PUSHED&status=FULFILLED'])(
      'TEST-W2C-ORD-002 accepts multiple statuses via %s',
      async (query) => {
        const result = assertStatus(
          await api('get', `/orders?${query}`, local.owner),
          200,
        );
        expect(result.page.totalRecords).toBe(3);
        expect(result.data.map((row: { id: string }) => row.id)).toEqual(
          expect.arrayContaining([pushed, ...fulfilled]),
        );
      },
    );

    it('TEST-W2C-ORD-003 rejects an unknown status', async () => {
      assertStatus(
        await api('get', '/orders?status=NOPE', local.owner),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('TEST-W2C-ORD-004 preserves unfiltered totals', async () => {
      const result = assertStatus(
        await api('get', '/orders', local.owner),
        200,
      );
      expect(result.data).toHaveLength(5);
      expect(result.page.totalRecords).toBe(5);
    });

    it('TEST-W2C-ORD-005 preserves the Dispatch read boundary', async () => {
      assertStatus(await api('get', '/orders?status=PUSHED', dispatcher), 403);
    });

    it('TEST-W2C-ORD-006 excludes matching orders from other tenants', async () => {
      const result = assertStatus(
        await api('get', '/orders?status=FULFILLED', local.owner),
        200,
      );
      expect(result.data).toHaveLength(2);
      expect(result.data.map((row: { id: string }) => row.id)).not.toContain(
        remoteFulfilled,
      );
      assertStatus(
        await api('get', '/orders?status=FULFILLED', {
          ...local.owner,
          tenantId: remote.owner.tenantId,
        }),
        403,
      );
    });
  });

  describe('TEST-OPW-ORD-001 server pricing', () => {
    it('prices lines from the catalogue and numbers the order', async () => {
      const order = await ordered();
      expect(order).toMatchObject({
        number: expect.stringMatching(/^ORD-/),
        status: 'PENDING_SETTLEMENT',
        paymentStatus: 'UNPAID',
        totalAmount: '3600.0000',
        paidAmount: '0.0000',
        currency: 'NGN',
        shiftId: null,
      });
      expect(order.items[0]).toMatchObject({
        name: 'Family Loaf',
        quantity: '3.0000',
        unitPrice: '1200.0000',
        lineTotal: '3600.0000',
      });
      expect(await audit(op.owner, 'order:create', order.id)).toMatchObject({
        lineCount: 1,
      });
    });

    it('keeps the price charged when the catalogue changes later', async () => {
      const order = await ordered();
      await db.query(
        'UPDATE catalog_items SET selling_price = 1500 WHERE id = $1',
        [op.items.loaf],
      );
      const again = assertStatus(
        await api('get', `/orders/${order.id}`, cashier),
        200,
      );
      expect(again.items[0].unitPrice).toBe('1200.0000');
      await db.query(
        'UPDATE catalog_items SET selling_price = 1200 WHERE id = $1',
        [op.items.loaf],
      );
    });

    it.each([
      [
        'a client price',
        () => ({
          lines: [{ itemId: op.items.loaf, quantity: '1', unitPrice: '1' }],
        }),
      ],
      ['a client total', () => ({ totalAmount: '1' })],
      [
        'a raw material',
        () => ({ lines: [{ itemId: op.items.flour, quantity: '1' }] }),
      ],
      [
        'an unknown item',
        () => ({ lines: [{ itemId: randomUUID(), quantity: '1' }] }),
      ],
      ['no lines', () => ({ lines: [] })],
      [
        'a repeated item',
        () => ({
          lines: [
            { itemId: op.items.loaf, quantity: '1' },
            { itemId: op.items.loaf, quantity: '1' },
          ],
        }),
      ],
      [
        'a zero quantity',
        () => ({ lines: [{ itemId: op.items.loaf, quantity: '0' }] }),
      ],
      [
        'a fractional loaf',
        () => ({ lines: [{ itemId: op.items.loaf, quantity: '1.5' }] }),
      ],
      ['an unknown customer', () => ({ customerId: randomUUID() })],
    ])('rejects %s', async (_n, patch) => {
      const before = await snapshot();
      assertStatus(await place(patch()), 400, 'VALIDATION_FAILED');
      expect(await snapshot()).toEqual(before);
    });

    it('rejects an item with no price or in another currency', async () => {
      const free = assertStatus(
        await api('post', '/items', op.owner).send({
          sku: 'FREE',
          name: 'Unpriced',
          itemType: 'FINISHED_GOOD',
          uom: 'EACH',
        }),
        201,
      );
      assertStatus(
        await place({ lines: [{ itemId: free.id, quantity: '1' }] }),
        400,
        'VALIDATION_FAILED',
      );
      await db.query(
        "UPDATE catalog_items SET selling_price = 5, currency = 'USD' WHERE id = $1",
        [free.id],
      );
      assertStatus(
        await place({ lines: [{ itemId: free.id, quantity: '1' }] }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('can only be taken at the cashier’s own reception', async () => {
      assertStatus(
        await place({ departmentId: op.departments.dispatch }),
        422,
        'LOCATION_INVALID',
      );
      assertStatus(await place({}, dispatcher), 403);
      assertStatus(await place({}, supervisor), 403);
    });

    it('is created once per key', async () => {
      const key = randomUUID();
      const first = assertStatus(
        await place({ tenders: [cash('3600')] }, cashier, key),
        201,
      );
      const before = await snapshot();
      const again = assertStatus(
        await place({ tenders: [cash('3600')] }, cashier, key),
        201,
      );
      expect(again.id).toBe(first.id);
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('TEST-OPW-ORD-003 tender rules', () => {
    it.each([
      [
        'a transfer without a reference',
        () => [{ tenderType: 'TRANSFER', amount: '100' }],
      ],
      ['a blank reference', () => [transfer('100', '  ')]],
      ['debt without a customer', () => [debt('100')]],
      ['a zero tender', () => [cash('0')]],
      ['a negative tender', () => [cash('-1')]],
      ['an unknown tender type', () => [{ tenderType: 'CHEQUE', amount: '1' }]],
    ])('rejects %s with nothing written', async (_n, tenders) => {
      const before = await snapshot();
      assertStatus(
        await place({ tenders: tenders() }),
        400,
        'VALIDATION_FAILED',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('rejects tenders over the total with nothing written', async () => {
      const before = await snapshot();
      assertStatus(
        await place({ tenders: [cash('2000'), transfer('1600.0001')] }),
        422,
        'TENDER_EXCEEDS_TOTAL',
      );
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('TEST-OPW-ORD-004 incremental payments', () => {
    it('recomputes the status with each payment', async () => {
      const order = await ordered();
      const first = assertStatus(await pay(order.id, [cash('1000')]), 201);
      expect(first).toMatchObject({
        paymentStatus: 'PARTIALLY_PAID',
        status: 'PENDING_SETTLEMENT',
        paidAmount: '1000.0000',
      });
      assertStatus(
        await pay(order.id, [cash('2600.01')]),
        422,
        'TENDER_EXCEEDS_TOTAL',
      );
      const second = assertStatus(
        await pay(order.id, [transfer('2600', 'FT-9')]),
        201,
      );
      expect(second).toMatchObject({
        paymentStatus: 'PAID',
        status: 'PAID_PENDING_DISPATCH',
        paidAmount: '3600.0000',
      });
      expect(second.payments).toHaveLength(2);
      expect(
        second.payments.find(
          (p: { tenderType: string }) => p.tenderType === 'TRANSFER',
        ).bankReference,
      ).toBe('FT-9');
      assertStatus(
        await pay(order.id, [cash('1')]),
        422,
        'TENDER_EXCEEDS_TOTAL',
      );
      await audit(op.owner, 'order:payment', order.id);
    });

    it('applies only what fits when two payments race', async () => {
      const order = await ordered();
      const results = await Promise.all([
        pay(order.id, [cash('3600')]),
        pay(order.id, [transfer('3600')]),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 422,
      ]);
    });

    it('does not post a retried payment twice', async () => {
      const order = await ordered();
      const key = randomUUID();
      assertStatus(await pay(order.id, [cash('100')], cashier, key), 201);
      const again = assertStatus(
        await pay(order.id, [cash('100')], cashier, key),
        201,
      );
      expect(again.paidAmount).toBe('100.0000');
    });
  });

  describe('TEST-OPW-ORD-005 cancellation', () => {
    it('reverses payments and debt with linked entries', async () => {
      const customerId = await newCustomer();
      const order = await ordered({
        customerId,
        tenders: [cash('600'), debt('3000')],
      });
      expect(await owed(customerId)).toBe(3000);
      const cancelled = assertStatus(await cancel(order.id), 201);
      expect(cancelled).toMatchObject({
        status: 'CANCELLED',
        paymentStatus: 'UNPAID',
        paidAmount: '0.0000',
        cancelReason: 'Customer changed mind',
      });
      const reversals = cancelled.payments.filter(
        (p: { reversesPaymentId: string | null }) => p.reversesPaymentId,
      );
      expect(reversals.map((p: { amount: string }) => p.amount).sort()).toEqual(
        ['-3000.0000', '-600.0000'],
      );
      expect(await owed(customerId)).toBe(0);
      await audit(op.owner, 'order:cancel', order.id);
      assertStatus(await cancel(order.id), 409, 'INVALID_STATUS_TRANSITION');
      assertStatus(
        await pay(order.id, [cash('1')]),
        409,
        'INVALID_STATUS_TRANSITION',
      );
    });

    it('is refused when the customer has already repaid that debt', async () => {
      const customerId = await newCustomer();
      const order = await ordered({ customerId, tenders: [debt('3600')] });
      assertStatus(await repay(customerId, '100'), 201);
      assertStatus(await cancel(order.id), 409, 'CONFLICT');
      expect(await owed(customerId)).toBe(3500);
    });

    it('needs a reason and the cancel permission', async () => {
      const order = await ordered();
      assertStatus(
        await cancel(order.id, cashier, ' '),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(await cancel(order.id, dispatcher), 403);
    });
  });

  describe('orders visibility', () => {
    it('lists orders for reception and managers, never for dispatch', async () => {
      await ordered();
      expect(
        assertStatus(await api('get', '/orders', cashier), 200).page
          .totalRecords,
      ).toBeGreaterThan(0);
      expect(
        assertStatus(await api('get', '/orders', manager), 200).page
          .totalRecords,
      ).toBeGreaterThan(0);
      const forDispatch = assertStatus(
        await api('get', '/orders', dispatcher),
        200,
      );
      expect(forDispatch.data).toEqual([]);
      const order = await ordered();
      assertStatus(await api('get', `/orders/${order.id}`, dispatcher), 403);
      assertStatus(await api('get', '/orders', supervisor), 403);
    });

    it('filters by status and hides other tenants', async () => {
      const paid = await ordered({ tenders: [cash('3600')] });
      const list = assertStatus(
        await api(
          'get',
          '/orders?status=PAID_PENDING_DISPATCH&pageSize=100',
          cashier,
        ),
        200,
      );
      expect(list.data.map((o: { id: string }) => o.id)).toContain(paid.id);
      expect(
        list.data.every(
          (o: { status: string }) => o.status === 'PAID_PENDING_DISPATCH',
        ),
      ).toBe(true);
      const other = await setup();
      assertStatus(await api('get', `/orders/${paid.id}`, other.owner), 404);
    });
  });

  const repay = (
    customerId: string,
    amount: string,
    patch: object = {},
    who: Actor = cashier,
    key?: string,
  ) =>
    post(
      `/customers/${customerId}/repayments`,
      who,
      {
        departmentId: op.departments.reception,
        amount,
        tenderType: 'CASH',
        ...patch,
      },
      key,
    );
  const ledger = async (customerId: string, query = '', who: Actor = cashier) =>
    assertStatus(
      await api('get', `/customers/${customerId}/ledger${query}`, who),
      200,
    );

  describe('TEST-OPW-CRD-001 debt charge', () => {
    it('adds a receivable with its running balance and age', async () => {
      const customerId = await newCustomer();
      await ordered({ customerId, tenders: [cash('600'), debt('3000')] });
      const view = await ledger(customerId);
      expect(view.balance).toBe('3000.0000');
      expect(view.data[0]).toMatchObject({
        entryType: 'DEBT_CHARGE',
        amount: '3000.0000',
        runningBalance: '3000.0000',
      });
      expect(view.aging).toEqual({
        days0to7: '3000.0000',
        days8to14: '0.0000',
        days15to30: '0.0000',
        over30: '0.0000',
      });
      // Only cash reached the drawer.
      const { rows } = await db.query(
        "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE customer_id = $1 AND tender_type = 'CASH'",
        [customerId],
      );
      expect(Number(rows[0].total)).toBe(600);
    });
  });

  describe('TEST-W2R-ORD-001..008 sending before payment', () => {
    const push = (id: string, key?: string) =>
      post(`/orders/${id}/push`, cashier, {}, key);
    const orderRow = async (id: string) =>
      (
        await db.query(
          'SELECT status, payment_status FROM orders WHERE id = $1',
          [id],
        )
      ).rows[0];

    it('001 lets only Reception create an order', async () => {
      const before = await snapshot();
      for (const who of [op.owner as unknown as Actor, manager])
        assertStatus(await place({}, who), 403, 'SCOPE_FORBIDDEN');
      expect(await snapshot()).toEqual(before);
    });

    it('002 refuses a walk-in order that is not fully paid', async () => {
      const unpaid = await ordered();
      const part = await ordered({ tenders: [cash('1000')] });
      for (const order of [unpaid, part]) {
        assertStatus(await push(order.id), 409, 'INVALID_STATUS_TRANSITION');
        expect((await orderRow(order.id)).status).toBe('PENDING_SETTLEMENT');
      }
    });

    it('003 sends a named customer’s order up to exactly their limit', async () => {
      const exact = await ordered({ customerId: await newCustomer('3600') });
      expect(assertStatus(await push(exact.id), 201)).toMatchObject({
        status: 'PUSHED',
        paymentStatus: 'UNPAID',
      });
      const over = await ordered({ customerId: await newCustomer('3599.99') });
      assertStatus(await push(over.id), 422, 'CREDIT_CEILING_EXCEEDED');
      expect((await orderRow(over.id)).status).toBe('PENDING_SETTLEMENT');
      const none = await ordered({ customerId: await newCustomer('0') });
      assertStatus(await push(none.id), 422, 'CREDIT_CEILING_EXCEEDED');
    });

    it('004 counts only what is left after a part payment', async () => {
      const customerId = await newCustomer('2600');
      const order = await ordered({ customerId, tenders: [cash('1000')] });
      expect(assertStatus(await push(order.id), 201).paymentStatus).toBe(
        'PARTIALLY_PAID',
      );
      expect((await ledger(customerId)).unpaidSentOrders).toBe('2600.0000');
    });

    it('005 never lets the same limit be used twice', async () => {
      const customerId = await newCustomer('5000');
      const [first, second] = [
        await ordered({ customerId }),
        await ordered({ customerId }),
      ];
      const results = await Promise.all([push(first.id), push(second.id)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      // A credit sale sees the sent order as well: 3600 + 2000 is over 5000.
      assertStatus(
        await place({ customerId, tenders: [debt('2000')] }),
        422,
        'CREDIT_CEILING_EXCEEDED',
      );
      await ordered({ customerId, tenders: [debt('1400')] });
    });

    it('006 counts existing debt, and repaying it frees the limit', async () => {
      const customerId = await newCustomer('5000');
      await ordered({ customerId, tenders: [debt('2000')] });
      const order = await ordered({ customerId });
      assertStatus(await push(order.id), 422, 'CREDIT_CEILING_EXCEEDED');
      assertStatus(
        await post(`/customers/${customerId}/repayments`, cashier, {
          departmentId: op.departments.reception,
          amount: '600',
          tenderType: 'CASH',
        }),
        201,
      );
      assertStatus(await push(order.id), 201);
    });

    it('007 takes payment after sending and after fulfilment', async () => {
      const customerId = await newCustomer('5000');
      const order = await ordered({ customerId });
      assertStatus(await push(order.id), 201);
      expect(
        assertStatus(await pay(order.id, [cash('1600')]), 201),
      ).toMatchObject({ status: 'PUSHED', paymentStatus: 'PARTIALLY_PAID' });
      // Stock movement on fulfilment has its own suite; only the status matters here.
      await db.query("UPDATE orders SET status = 'FULFILLED' WHERE id = $1", [
        order.id,
      ]);
      expect((await ledger(customerId)).unpaidSentOrders).toBe('2000.0000');
      expect(
        assertStatus(await pay(order.id, [transfer('2000')]), 201),
      ).toMatchObject({ status: 'FULFILLED', paymentStatus: 'PAID' });
      expect((await ledger(customerId)).unpaidSentOrders).toBe('0.0000');
      assertStatus(
        await pay(order.id, [cash('1')]),
        422,
        'TENDER_EXCEEDS_TOTAL',
      );
    });

    it('008 moves a sent order onto credit without counting it twice', async () => {
      const customerId = await newCustomer('3600');
      const order = await ordered({ customerId });
      const key = randomUUID();
      const sent = assertStatus(await push(order.id, key), 201);
      expect(assertStatus(await push(order.id, key), 201)).toEqual(sent);
      expect(
        assertStatus(await pay(order.id, [debt('3600')]), 201),
      ).toMatchObject({
        status: 'PUSHED',
        paymentStatus: 'CREDIT_OUTSTANDING',
      });
      expect(await ledger(customerId)).toMatchObject({
        balance: '3600.0000',
        unpaidSentOrders: '0.0000',
      });
    });
  });

  describe('TEST-OPW-CRD-002/003 ceiling', () => {
    it('blocks debt above the ceiling and writes nothing', async () => {
      const customerId = await newCustomer('5000');
      await ordered({ customerId, tenders: [debt('3000')] });
      const before = await snapshot();
      assertStatus(
        await place({ customerId, tenders: [debt('2000.0001')] }),
        422,
        'CREDIT_CEILING_EXCEEDED',
      );
      expect(await snapshot()).toEqual(before);
      await ordered({ customerId, tenders: [debt('2000')] });
      expect(await owed(customerId)).toBe(5000);
    });

    it('always stops a sale over the credit limit even if stored settings have blockSalesOverCeiling=false (ADM-12.5)', async () => {
      const fresh = await setup();
      await db.query(
        `UPDATE tenants SET settings = jsonb_set(settings, '{operations}', '{"credit":{"blockSalesOverCeiling":false}}', true) WHERE id = $1`,
        [fresh.owner.tenantId],
      );
      await db.query(
        'UPDATE customers SET credit_ceiling = 100 WHERE id = $1',
        [fresh.customerId],
      );
      const freshCashier = await actor(fresh, 'RECEPTIONIST', [
        fresh.departments.reception,
      ]);
      assertStatus(
        await post('/orders', freshCashier, {
          departmentId: fresh.departments.reception,
          lines: [{ itemId: fresh.items.loaf, quantity: '1' }],
          customerId: fresh.customerId,
          tenders: [debt('1200')],
        }),
        422,
        'CREDIT_CEILING_EXCEEDED',
      );
    });

    it('refuses debt for an inactive customer', async () => {
      const customerId = await newCustomer();
      await db.query("UPDATE customers SET status = 'INACTIVE' WHERE id = $1", [
        customerId,
      ]);
      assertStatus(
        await place({ customerId, tenders: [debt('100')] }),
        400,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('TEST-OPW-CRD-004 repayment', () => {
    const indebted = async () => {
      const customerId = await newCustomer();
      await ordered({ customerId, tenders: [cash('600'), debt('3000')] });
      return customerId;
    };

    it('records the money received and reduces the balance', async () => {
      const customerId = await indebted();
      const receipt = assertStatus(await repay(customerId, '1000'), 201);
      expect(receipt).toMatchObject({
        amount: '1000.0000',
        tenderType: 'CASH',
        balance: '2000.0000',
      });
      const { rows } = await db.query(
        'SELECT purpose, tender_type, amount FROM payments WHERE id = $1',
        [receipt.paymentId],
      );
      expect(rows[0]).toMatchObject({
        purpose: 'DEBT_REPAYMENT',
        tender_type: 'CASH',
        amount: '1000.0000',
      });
      const view = await ledger(customerId);
      expect(view.data.map((e: { entryType: string }) => e.entryType)).toEqual([
        'REPAYMENT',
        'DEBT_CHARGE',
      ]);
      expect(
        view.data.map((e: { runningBalance: string }) => e.runningBalance),
      ).toEqual(['2000.0000', '3000.0000']);
      await audit(op.owner, 'customer:repayment', customerId);
    });

    it.each([
      ['more than is owed', '3000.0001', {}, 422, 'REPAYMENT_EXCEEDS_BALANCE'],
      ['nothing', '0', {}, 400, 'VALIDATION_FAILED'],
      ['as debt', '10', { tenderType: 'DEBT' }, 400, 'VALIDATION_FAILED'],
      [
        'by transfer without a reference',
        '10',
        { tenderType: 'TRANSFER' },
        400,
        'VALIDATION_FAILED',
      ],
    ])('rejects paying %s', async (_n, amount, patch, status, code) => {
      const customerId = await indebted();
      assertStatus(await repay(customerId, amount, patch), status, code);
      expect(await owed(customerId)).toBe(3000);
    });

    it('takes a transfer with its reference and replays a retry once', async () => {
      const customerId = await indebted();
      const key = randomUUID();
      const body = { tenderType: 'TRANSFER', bankReference: 'FT-1' };
      assertStatus(await repay(customerId, '3000', body, cashier, key), 201);
      assertStatus(await repay(customerId, '3000', body, cashier, key), 201);
      expect(await owed(customerId)).toBe(0);
      assertStatus(
        await repay(customerId, '1'),
        422,
        'REPAYMENT_EXCEEDS_BALANCE',
      );
    });

    it('cannot overpay when two repayments race', async () => {
      const customerId = await indebted();
      const results = await Promise.all([
        repay(customerId, '3000'),
        repay(customerId, '3000'),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 422,
      ]);
      expect(await owed(customerId)).toBe(0);
    });

    it('is not open to other departments', async () => {
      const customerId = await indebted();
      assertStatus(await repay(customerId, '1', {}, dispatcher), 403);
      assertStatus(
        await api('get', `/customers/${customerId}/ledger`, dispatcher),
        403,
      );
      assertStatus(
        await api('get', `/customers/${customerId}/ledger`, supervisor),
        403,
      );
      const other = await setup();
      assertStatus(
        await api('get', `/customers/${customerId}/ledger`, other.owner),
        404,
      );
    });
  });

  describe('TEST-OPW-CRD-005 aging', () => {
    it('settles the oldest charges first and buckets what is left', async () => {
      const customerId = await newCustomer('100000');
      const add = (type: string, amount: number, daysAgo: number) =>
        db.query(
          `INSERT INTO customer_ledger_entries (tenant_id, customer_id, entry_type, amount, currency, created_by_membership_id, created_at)
           VALUES ($1, $2, $3, $4, 'NGN', $5, now() - ($6::int * interval '1 day') - interval '1 hour')`,
          [
            op.owner.tenantId,
            customerId,
            type,
            amount,
            op.owner.membershipId,
            daysAgo,
          ],
        );
      await add('DEBT_CHARGE', 100, 45);
      await add('DEBT_CHARGE', 200, 20);
      await add('DEBT_CHARGE', 300, 10);
      await add('DEBT_CHARGE', 400, 7);
      await add('DEBT_CHARGE', 50, 8);
      await add('REPAYMENT', -150, 1);
      const view = await ledger(customerId);
      expect(view.balance).toBe('900.0000');
      expect(view.aging).toEqual({
        days0to7: '400.0000',
        days8to14: '350.0000',
        days15to30: '150.0000',
        over30: '0.0000',
      });
    });

    it('pages the history with a cursor and a continuous running balance', async () => {
      const customerId = await newCustomer('100000');
      for (let i = 0; i < 3; i += 1)
        await ordered({ customerId, tenders: [debt('10')] });
      const first = await ledger(customerId, '?limit=2');
      expect(
        first.data.map((e: { runningBalance: string }) => e.runningBalance),
      ).toEqual(['30.0000', '20.0000']);
      const second = await ledger(
        customerId,
        `?limit=2&cursor=${first.page.nextCursor}`,
      );
      expect(
        second.data.map((e: { runningBalance: string }) => e.runningBalance),
      ).toEqual(['10.0000']);
      expect(second.page.nextCursor).toBeNull();
      assertStatus(
        await api(
          'get',
          `/customers/${customerId}/ledger?cursor=nonsense`,
          cashier,
        ),
        400,
      );
    });
  });

  describe('TEST-OPW-CRD-006 concurrent debt', () => {
    it('lets only one of two sales that together exceed the ceiling through', async () => {
      const customerId = await newCustomer('2000');
      const sale = () =>
        place({
          lines: [{ itemId: op.items.loaf, quantity: '1' }],
          customerId,
          tenders: [debt('1200')],
        });
      const results = await Promise.all([sale(), sale()]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 422,
      ]);
      expect(await owed(customerId)).toBe(1200);
    });
  });
  describe('TEST-MOD-API order detail names', () => {
    const detail = async (id: string, who: Actor = manager) =>
      assertStatus(await api('get', `/orders/${id}`, who), 200);
    const name = async (who: Actor) => {
      const { rows } = await db.query<{ display_name: string }>(
        'SELECT display_name FROM tenant_memberships WHERE id = $1',
        [who.membershipId],
      );
      return rows[0]!.display_name;
    };

    it('TEST-MOD-API-001 names the department and every actor on a fulfilled order', async () => {
      await db.query(
        `INSERT INTO inventory_balances (tenant_id, department_id, item_id, quantity)
         VALUES ($1, $2, $3, 50)
         ON CONFLICT (tenant_id, department_id, item_id) DO UPDATE SET quantity = 50`,
        [op.owner.tenantId, op.departments.dispatch, op.items.loaf],
      );
      const order = await ordered({ tenders: [cash('3600')] });
      assertStatus(await post(`/orders/${order.id}/push`, cashier), 201);
      assertStatus(await post(`/orders/${order.id}/fulfill`, dispatcher), 201);
      const body = await detail(order.id);
      expect(body).toMatchObject({
        departmentName: 'Reception',
        dispatchDepartmentName: 'Dispatch',
        createdByName: await name(cashier),
        pushedByName: await name(cashier),
        fulfilledByName: await name(dispatcher),
        cancelledByName: null,
      });
    });

    it('TEST-MOD-API-002 names who cancelled a cancelled order', async () => {
      const order = await ordered({ tenders: [cash('3600')] });
      assertStatus(await cancel(order.id, manager), 201);
      const body = await detail(order.id);
      expect(body.cancelReason).toBe('Customer changed mind');
      expect(body.cancelledByName).toBe(await name(manager));
      expect(body.pushedByName).toBeNull();
    });

    it('TEST-MOD-API-003 leaves the list without name fields', async () => {
      await ordered();
      const list = assertStatus(await api('get', '/orders', manager), 200);
      expect(list.data.length).toBeGreaterThan(0);
      for (const row of list.data)
        for (const key of ['departmentName', 'createdByName', 'pushedByName'])
          expect(row).not.toHaveProperty(key);
    });

    it('TEST-MOD-API-004 returns 404 for an order of another tenant', async () => {
      const order = await ordered();
      const other = await setup();
      assertStatus(await api('get', `/orders/${order.id}`, other.owner), 404);
    });

    it('TEST-MOD-API-005 keeps Dispatch and Production out of the detail', async () => {
      const order = await ordered();
      assertStatus(await api('get', `/orders/${order.id}`, dispatcher), 403);
      assertStatus(await api('get', `/orders/${order.id}`, supervisor), 403);
    });

    it('TEST-MOD-API-006 still resolves a name after the member is suspended', async () => {
      const order = await ordered();
      await db.query(
        "UPDATE tenant_memberships SET status = 'SUSPENDED' WHERE id = $1",
        [cashier.membershipId],
      );
      try {
        const body = await detail(order.id);
        expect(body.createdByName).toBe(await name(cashier));
      } finally {
        await db.query(
          "UPDATE tenant_memberships SET status = 'ACTIVE' WHERE id = $1",
          [cashier.membershipId],
        );
      }
    });
  });
});
