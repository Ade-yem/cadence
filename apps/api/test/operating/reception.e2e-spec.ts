/**
 * @file TEST-W2R-REC-001..008: the drawer, cash handed to a person, credit accounts, order search
 * and the Reception log.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Reception workspace', () => {
  const { api, db, setup, actor, post } = operatingApp();

  let op: Operating;
  let cashier: Actor;
  let nextCashier: Actor;
  let manager: Actor;
  let dispatcher: Actor;
  let baker: Actor;
  let shift: { id: string; version: number };
  const orders: Record<string, { id: string; number: string }> = {};

  const order = async (quantity: string, customerId?: string) => {
    const created = assertStatus(
      await post('/orders', cashier, {
        departmentId: op.departments.reception,
        customerId,
        lines: [{ itemId: op.items.loaf, quantity }],
      }),
      201,
    );
    return created as { id: string; number: string };
  };
  const pay = async (id: string, tenders: object[]) =>
    assertStatus(
      await post(`/orders/${id}/payments`, cashier, { tenders }),
      201,
    );
  const drawer = async () =>
    assertStatus(await api('get', `/shifts/${shift.id}/cash`, cashier), 200);

  beforeAll(async () => {
    op = await setup();
    cashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    nextCashier = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    manager = await actor(op, 'MANAGER', [op.departments.reception]);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    baker = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    // The first shift of a department has no earlier count to carry over.
    const previous = await api(
      'get',
      `/shifts/previous?departmentId=${op.departments.reception}`,
      cashier,
    );
    expect(previous.status).toBe(200);
    expect(previous.body?.id).toBeUndefined();
    shift = assertStatus(
      await post('/shifts/open', cashier, {
        departmentId: op.departments.reception,
        counts: [{ kind: 'CASH', counted: '10000.0000', currency: 'NGN' }],
      }),
      201,
    );
  });

  it('TEST-W2R-REC-001: the drawer adds cash sales and repayments and ignores other tenders', async () => {
    orders.cash = await order('5');
    await pay(orders.cash.id, [{ tenderType: 'CASH', amount: '6000' }]);
    orders.split = await order('4', op.customerId);
    await pay(orders.split.id, [
      { tenderType: 'TRANSFER', amount: '1800', bankReference: 'TRF-1' },
      { tenderType: 'DEBT', amount: '3000' },
    ]);
    assertStatus(
      await post(`/customers/${op.customerId}/repayments`, cashier, {
        departmentId: op.departments.reception,
        amount: '1000',
        tenderType: 'CASH',
      }),
      201,
    );
    orders.unpaid = await order('1');

    expect(await drawer()).toMatchObject({
      currency: 'NGN',
      openingFloat: '10000.0000',
      sales: '6000.0000',
      repayments: '1000.0000',
      paidOut: '0.0000',
      expected: '17000.0000',
      transfers: '1800.0000',
      onCredit: '3000.0000',
      unpaidOrders: '1200.0000',
    });
  });

  it('TEST-W2R-REC-002: cancelling a paid order takes the cash back out of the drawer', async () => {
    const cancelled = await order('2');
    await pay(cancelled.id, [{ tenderType: 'CASH', amount: '2400' }]);
    expect((await drawer()).expected).toBe('19400.0000');
    const current = assertStatus(
      await api('get', `/orders/${cancelled.id}`, cashier),
      200,
    );
    expect(current.payments[0].createdByName).toMatch(/^RECEPTIONIST/);
    assertStatus(
      await post(`/orders/${cancelled.id}/cancel`, cashier, {
        reason: 'Customer changed their mind',
      }),
      201,
    );
    const after = await drawer();
    expect(after.expected).toBe('17000.0000');
    // A cancelled order is not money anyone still owes.
    expect(after.unpaidOrders).toBe('1200.0000');
  });

  it('TEST-W2R-REC-003: cash can be handed to a manager, who alone confirms it', async () => {
    const people = assertStatus(
      await api(
        'get',
        `/expenses/recipients?departmentId=${op.departments.reception}`,
        cashier,
      ),
      200,
    );
    expect(Object.keys(people[0]).sort()).toEqual([
      'displayName',
      'membershipId',
      'roleName',
    ]);
    const ids = people.map((p: { membershipId: string }) => p.membershipId);
    expect(ids).toContain(manager.membershipId);
    expect(ids).not.toContain(nextCashier.membershipId);

    const body = {
      departmentId: op.departments.reception,
      kind: 'HANDOVER',
      category: 'OTHER',
      amount: '7000',
      reason: 'Banking',
      recipientMembershipId: manager.membershipId,
    };
    const key = randomUUID();
    const handed = assertStatus(
      await post('/expenses', cashier, body, key),
      201,
    );
    const again = assertStatus(
      await post('/expenses', cashier, body, key),
      201,
    );
    expect(again.id).toBe(handed.id);
    // Nothing is spent, so nothing waits for approval.
    expect(handed).toMatchObject({
      status: 'APPROVED',
      kind: 'HANDOVER',
      shiftId: shift.id,
      receivedAt: null,
    });
    const now = await drawer();
    expect(now).toMatchObject({ paidOut: '7000.0000', expected: '10000.0000' });
    expect(now.outflows).toHaveLength(1);
    expect(now.outflows[0].awaitingReceipt).toBe(true);

    const waiting = async () =>
      assertStatus(
        await api('get', '/expenses?awaitingMyReceipt=true', manager),
        200,
      ).data;
    expect(await waiting()).toHaveLength(1);
    expect(
      (await post(`/expenses/${handed.id}/confirm-receipt`, op.owner)).status,
    ).toBe(403);
    const confirmed = assertStatus(
      await post(`/expenses/${handed.id}/confirm-receipt`, manager),
      201,
    );
    expect(confirmed.receivedAt).toBeTruthy();
    expect((await drawer()).outflows[0].awaitingReceipt).toBe(false);
    expect(
      (await post(`/expenses/${handed.id}/confirm-receipt`, manager)).status,
    ).toBe(409);
    expect(await waiting()).toEqual([]);
  });

  it('TEST-W2R-REC-004: refuses impossible cash records', async () => {
    const base = {
      departmentId: op.departments.reception,
      category: 'OTHER',
      amount: '100',
      reason: 'Test',
    };
    const refused = async (extra: object, code: string) => {
      const res = await post('/expenses', cashier, { ...base, ...extra });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe(code);
      return res.body;
    };
    const tooMuch = await refused(
      { amount: '10000.01', kind: 'HANDOVER', payee: 'Driver' },
      'DRAWER_INSUFFICIENT',
    );
    expect(tooMuch.details).toEqual({ available: '10000.0000' });
    await refused({ kind: 'HANDOVER' }, 'VALIDATION_FAILED');
    await refused(
      { recipientMembershipId: manager.membershipId },
      'VALIDATION_FAILED',
    );
    await refused(
      { kind: 'HANDOVER', recipientMembershipId: cashier.membershipId },
      'VALIDATION_FAILED',
    );
    // A colleague at the same desk is not someone cash can be signed over to.
    await refused(
      { kind: 'HANDOVER', recipientMembershipId: nextCashier.membershipId },
      'VALIDATION_FAILED',
    );
    expect((await drawer()).expected).toBe('10000.0000');
  });

  it('TEST-W2R-REC-005: spending leaves the drawer on approval and returns on reversal', async () => {
    const spent = assertStatus(
      await post('/expenses', cashier, {
        departmentId: op.departments.reception,
        category: 'TRANSPORT',
        amount: '500',
        reason: 'Delivery fare',
      }),
      201,
    );
    expect(spent.status).toBe('PENDING_APPROVAL');
    expect(await drawer()).toMatchObject({
      awaitingApproval: '500.0000',
      expected: '10000.0000',
    });
    assertStatus(
      await post(`/expenses/${spent.id}/approve`, manager, {
        expectedVersion: spent.version,
      }),
      201,
    );
    expect((await drawer()).expected).toBe('9500.0000');
    const reversal = assertStatus(
      await post(`/expenses/${spent.id}/reverse`, manager, {
        reason: 'Fare refunded',
      }),
      201,
    );
    expect(reversal.shiftId).toBe(shift.id);
    expect(await drawer()).toMatchObject({
      awaitingApproval: '0.0000',
      expected: '10000.0000',
    });
  });

  it('TEST-W2R-REC-006: orders are found by number, customer and date', async () => {
    const find = async (query: string) =>
      assertStatus(await api('get', `/orders?${query}`, cashier), 200).data.map(
        (o: { id: string }) => o.id,
      );
    expect(await find(`search=${orders.cash!.number.toLowerCase()}`)).toEqual([
      orders.cash!.id,
    ]);
    expect(await find('search=ade%20sto')).toEqual([orders.split!.id]);
    // Wildcards are ordinary characters.
    expect(await find('search=%25')).toEqual([]);
    await db.query(
      "UPDATE orders SET created_at = now() - interval '10 days' WHERE id = $1",
      [orders.unpaid!.id],
    );
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const recent = await find(`from=${week}`);
    expect(recent).toContain(orders.cash!.id);
    expect(recent).not.toContain(orders.unpaid!.id);
    expect((await api('get', '/orders?from=yesterday', cashier)).status).toBe(
      400,
    );
  });

  it('TEST-W2R-REC-007: credit accounts match the ledger and stay with people who handle money', async () => {
    const credit = assertStatus(
      await api('get', '/credit/accounts', cashier),
      200,
    );
    expect(credit.total).toBe('2000.0000');
    expect(credit.aging).toEqual({
      days0to7: '2000.0000',
      days8to14: '0.0000',
      days15to30: '0.0000',
      over30: '0.0000',
    });
    expect(credit.accounts).toHaveLength(1);
    expect(credit.accounts[0]).toMatchObject({
      customerId: op.customerId,
      balance: '2000.0000',
      creditCeiling: '5000.0000',
      oldestUnpaid: { orderNumber: orders.split!.number },
    });
    const ledger = assertStatus(
      await api('get', `/customers/${op.customerId}/ledger`, cashier),
      200,
    );
    expect(ledger.balance).toBe(credit.accounts[0].balance);
    const kinds = ledger.data.map(
      (e: { entryType: string; tenderType: string; orderNumber: string }) => [
        e.entryType,
        e.tenderType,
        e.orderNumber,
      ],
    );
    expect(kinds).toContainEqual(['REPAYMENT', 'CASH', null]);
    expect(kinds).toContainEqual(['DEBT_CHARGE', null, orders.split!.number]);

    for (const who of [dispatcher, baker]) {
      expect((await api('get', '/credit/accounts', who)).status).toBe(403);
      expect((await api('get', `/shifts/${shift.id}/cash`, who)).status).toBe(
        403,
      );
    }
    const raised = await post('/customers', cashier, {
      displayName: 'Big Spender',
      creditCeiling: '900000',
    });
    expect(raised.status).toBe(403);
    expect(
      (
        await post('/customers', cashier, {
          displayName: 'Bad Phone',
          phone: 'call me',
        })
      ).status,
    ).toBe(400);
  });

  it('TEST-W2R-REC-008: the incoming count must match, then the log tells the story', async () => {
    const counts = [{ kind: 'CASH', counted: '10000.0000', currency: 'NGN' }];
    const open = assertStatus(
      await api('get', `/shifts/${shift.id}`, cashier),
      200,
    );
    // A correct count needs no explanation.
    const drafted = assertStatus(
      await post(`/shifts/${shift.id}/draft-handover`, cashier, {
        expectedVersion: open.version,
        counts,
      }),
      201,
    );
    const sign = (cashCounted: string) =>
      post(`/shifts/${shift.id}/co-sign`, nextCashier, {
        decision: 'CO_SIGNED',
        cashCounted,
        expectedVersion: drafted.version,
      });
    expect((await sign('9000')).status).toBe(422);
    assertStatus(await sign('10000'), 201);

    const previous = assertStatus(
      await api(
        'get',
        `/shifts/previous?departmentId=${op.departments.reception}`,
        nextCashier,
      ),
      200,
    );
    expect(previous.id).toBe(shift.id);
    expect(
      previous.signatures.map((s: { signedByName: string }) => s.signedByName),
    ).toHaveLength(2);

    type Entry = {
      type: string;
      title: string;
      detail?: string;
      amount?: string;
    };
    const feed = async (who: Actor, query = '') =>
      assertStatus(await api('get', `/activity?limit=100${query}`, who), 200)
        .data as Entry[];
    const log = await feed(cashier);
    const types = new Set(log.map((e) => e.type));
    for (const type of [
      'SHIFT_OPENED',
      'ORDER_TAKEN',
      'ORDER_CANCELLED',
      'PAYMENT_TAKEN',
      'PAYMENT_REVERSED',
      'REPAYMENT_TAKEN',
      'CASH_HANDED_OVER',
      'HANDOVER_SUBMITTED',
      'SHIFT_SEALED',
    ])
      expect(types, type).toContain(type);
    expect(log.find((e) => e.type === 'SHIFT_OPENED')!.amount).toBe(
      '10000.0000',
    );
    // Both sides of the handover show the drawer count as money, not as a comment.
    for (const type of ['HANDOVER_SUBMITTED', 'SHIFT_SEALED']) {
      const signed = log.find((e) => e.type === type)!;
      expect(signed.amount, type).toBe('10000.0000');
      expect(signed.detail, type).toBeUndefined();
    }
    const found = await feed(cashier, `&q=${orders.split!.number}`);
    expect(found.length).toBeGreaterThan(1);
    expect(found.every((e) => e.title.includes(orders.split!.number))).toBe(
      true,
    );
    expect(
      await feed(
        cashier,
        `&from=${new Date(Date.now() + 60_000).toISOString()}`,
      ),
    ).toEqual([]);

    // Dispatch may read orders, but never what anyone paid.
    const theirs = await feed(dispatcher);
    expect(theirs.every((e) => e.amount === undefined)).toBe(true);
    expect(theirs.some((e) => /PAYMENT|ORDER_/.test(e.type))).toBe(false);
  });
});
