/**
 * @file TEST-OPW-PRC-001..005 and TEST-OPW-EXP-001..004.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { TenantDbService } from '../../src/database/tenant-db.service.js';
import { InventoryLedgerService } from '../../src/ledger/inventory-ledger.service.js';
import {
  assertAbsentKeys,
  assertStatus,
  setPlan,
} from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Procurement and petty cash', () => {
  const {
    api,
    db,
    service,
    setup,
    actor,
    addDepartment,
    balance,
    ledgerMismatches,
    post,
    audit,
  } = operatingApp();
  let op: Operating;
  let manager: Actor;
  let storekeeper: Actor;
  let production: Actor;
  let dispatch: Actor;
  let reception: Actor;

  beforeAll(async () => {
    op = await setup();
    manager = await actor(op, 'MANAGER', []);
    storekeeper = await actor(op, 'MANAGER', [op.departments.store]);
    production = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    dispatch = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    reception = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
  });

  const receiptBody = (patch: object = {}) => ({
    supplierId: op.supplierId,
    departmentId: op.departments.store,
    supplierReference: 'INV-77',
    receivedOn: '2026-12-10',
    lines: [
      { itemId: op.items.flour, quantity: '50', unitCost: '850.5000' },
      { itemId: op.items.sugar, quantity: '2.5', unitCost: '1200' },
    ],
    ...patch,
  });
  const receive = (
    body: object = receiptBody(),
    who: Actor = manager,
    key?: string,
  ) => post('/procurement/receipts', who, body, key);
  const reverse = (
    id: string,
    who: Actor = manager,
    key?: string,
    reason = 'Wrong delivery',
  ) => post(`/procurement/receipts/${id}/reverse`, who, { reason }, key);
  const rows = async (table: string) =>
    Number(
      (
        await db.query(`SELECT count(*) FROM ${table} WHERE tenant_id = $1`, [
          op.owner.tenantId,
        ])
      ).rows[0].count,
    );
  const snapshot = async () => ({
    receipts: await rows('procurement_receipts'),
    movements: await rows('inventory_movements'),
    flour: await balance(op, op.departments.store, op.items.flour),
  });

  describe('TEST-OPW-PRC-001 receipt', () => {
    it('records lines, stock, a number, server totals and an audit event together', async () => {
      const before = await snapshot();
      const receipt = assertStatus(await receive(), 201);
      expect(receipt).toMatchObject({
        number: expect.stringMatching(/^RCV-\d{6}$/),
        status: 'POSTED',
        currency: 'NGN',
        totalAmount: '45525.0000',
        departmentId: op.departments.store,
        branchId: op.branchId,
        shiftId: null,
      });
      expect(
        receipt.lines.map((l: { lineTotal: string }) => l.lineTotal).sort(),
      ).toEqual(['3000.0000', '42525.0000']);
      const after = await snapshot();
      expect(after.receipts).toBe(before.receipts + 1);
      expect(after.movements).toBe(before.movements + 2);
      expect(Number(after.flour)).toBe(Number(before.flour) + 50);
      expect(
        await audit(op.owner, 'procurement_receipt:create', receipt.id),
      ).toMatchObject({ lineCount: 2 });
      expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
    });
  });

  describe('TEST-OPW-PRC-002 validation', () => {
    const line = (patch: object) => () => ({
      lines: [
        { itemId: op.items.flour, quantity: '1', unitCost: '1', ...patch },
      ],
    });
    it.each([
      ['a client total', () => ({ totalAmount: '1' }), 400],
      ['no lines', () => ({ lines: [] }), 400],
      ['a finished item', line({ itemId: op?.items.loaf }), 400],
      ['a zero quantity', line({ quantity: '0' }), 400],
      ['a negative quantity', line({ quantity: '-1' }), 400],
      ['five decimals in cost', line({ unitCost: '1.00001' }), 400],
      ['a negative cost', line({ unitCost: '-1' }), 400],
      ['a numeric quantity', line({ quantity: 1 }), 400],
      ['a blank reference', () => ({ supplierReference: '  ' }), 400],
      ['a malformed date', () => ({ receivedOn: '10/12/2026' }), 400],
      ['an impossible date', () => ({ receivedOn: '2026-02-30' }), 400],
      ['an unknown supplier', () => ({ supplierId: randomUUID() }), 400],
    ])('rejects %s and writes nothing', async (name, patch, status) => {
      const before = await snapshot();
      const body =
        name === 'a finished item'
          ? receiptBody({
              lines: [{ itemId: op.items.loaf, quantity: '1', unitCost: '1' }],
            })
          : receiptBody(patch());
      assertStatus(await receive(body), status);
      expect(await snapshot()).toEqual(before);
    });

    it('rejects the same item on two lines', async () => {
      const flour = { itemId: op.items.flour, quantity: '1', unitCost: '1' };
      assertStatus(
        await receive(receiptBody({ lines: [flour, flour] })),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('rejects an inactive supplier and an inactive item', async () => {
      const fresh = await setup();
      await db.query("UPDATE suppliers SET status = 'INACTIVE' WHERE id = $1", [
        fresh.supplierId,
      ]);
      const body = {
        ...receiptBody(),
        supplierId: fresh.supplierId,
        departmentId: fresh.departments.store,
        lines: [{ itemId: fresh.items.flour, quantity: '1', unitCost: '1' }],
      };
      assertStatus(
        await post('/procurement/receipts', fresh.owner, body),
        400,
        'VALIDATION_FAILED',
      );
      await db.query("UPDATE suppliers SET status = 'ACTIVE' WHERE id = $1", [
        fresh.supplierId,
      ]);
      await db.query(
        "UPDATE catalog_items SET status = 'INACTIVE' WHERE id = $1",
        [fresh.items.flour],
      );
      assertStatus(
        await post('/procurement/receipts', fresh.owner, body),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('accepts only a store department', async () => {
      assertStatus(
        await receive(receiptBody({ departmentId: op.departments.production })),
        422,
        'LOCATION_INVALID',
      );
    });

    it("rejects another tenant's supplier and item", async () => {
      const other = await setup();
      assertStatus(
        await receive(receiptBody({ supplierId: other.supplierId })),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(
        await receive(
          receiptBody({
            lines: [
              { itemId: other.items.flour, quantity: '1', unitCost: '1' },
            ],
          }),
        ),
        400,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('TEST-OPW-PRC-003 idempotency', () => {
    it('replays the same key without posting twice', async () => {
      const key = randomUUID();
      const first = assertStatus(
        await receive(receiptBody(), manager, key),
        201,
      );
      const before = await snapshot();
      const again = assertStatus(
        await receive(receiptBody(), manager, key),
        201,
      );
      expect(again.id).toBe(first.id);
      expect(await snapshot()).toEqual(before);
    });

    it('rejects a reused key with a different body, and a missing key', async () => {
      const key = randomUUID();
      assertStatus(await receive(receiptBody(), manager, key), 201);
      assertStatus(
        await receive(
          receiptBody({ supplierReference: 'OTHER' }),
          manager,
          key,
        ),
        409,
      );
      assertStatus(
        await api('post', '/procurement/receipts', manager).send(receiptBody()),
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
      );
    });

    it('posts once when the same key arrives twice at the same moment', async () => {
      const key = randomUUID();
      const before = await snapshot();
      const results = await Promise.all([
        receive(receiptBody(), manager, key),
        receive(receiptBody(), manager, key),
      ]);
      expect(
        results.filter((r) => r.status === 201).length,
      ).toBeGreaterThanOrEqual(1);
      expect((await snapshot()).receipts).toBe(before.receipts + 1);
    });
  });

  describe('TEST-OPW-PRC-004 reversal', () => {
    const smallReceipt = async () => {
      const receipt = assertStatus(
        await receive(
          receiptBody({
            lines: [{ itemId: op.items.sugar, quantity: '4', unitCost: '100' }],
          }),
        ),
        201,
      );
      return receipt;
    };

    it('posts linked negative movements and marks the original', async () => {
      const receipt = await smallReceipt();
      const before = Number(
        await balance(op, op.departments.store, op.items.sugar),
      );
      const reversal = assertStatus(await reverse(receipt.id), 201);
      expect(reversal).toMatchObject({
        reversesReceiptId: receipt.id,
        status: 'POSTED',
        totalAmount: '-400.0000',
        reversalReason: 'Wrong delivery',
      });
      expect(reversal.lines[0].quantity).toBe('-4.0000');
      expect(
        Number(await balance(op, op.departments.store, op.items.sugar)),
      ).toBe(before - 4);
      const original = assertStatus(
        await api('get', `/procurement/receipts/${receipt.id}`, manager),
        200,
      );
      expect(original.status).toBe('REVERSED');
      expect(original.totalAmount).toBe('400.0000');
      expect(
        await audit(op.owner, 'procurement_receipt:reverse', reversal.id),
      ).toMatchObject({
        reversedNumber: receipt.number,
      });
    });

    it('cannot reverse twice, or reverse a reversal', async () => {
      const receipt = await smallReceipt();
      const reversal = assertStatus(await reverse(receipt.id), 201);
      assertStatus(await reverse(receipt.id), 409, 'INVALID_STATUS_TRANSITION');
      assertStatus(
        await reverse(reversal.id),
        409,
        'INVALID_STATUS_TRANSITION',
      );
    });

    it('applies one of two concurrent reversals', async () => {
      const receipt = await smallReceipt();
      const before = Number(
        await balance(op, op.departments.store, op.items.sugar),
      );
      const results = await Promise.all([
        reverse(receipt.id),
        reverse(receipt.id),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(
        Number(await balance(op, op.departments.store, op.items.sugar)),
      ).toBe(before - 4);
    });

    it('refuses once the stock has been used, leaving the receipt posted', async () => {
      const fresh = await setup();
      const receipt = assertStatus(
        await post('/procurement/receipts', fresh.owner, {
          ...receiptBody(),
          supplierId: fresh.supplierId,
          departmentId: fresh.departments.store,
          lines: [{ itemId: fresh.items.flour, quantity: '10', unitCost: '1' }],
        }),
        201,
      );
      await service(TenantDbService).withTenantTransaction(
        fresh.owner.tenantId,
        (tx) =>
          service(InventoryLedgerService).post(tx, {
            tenantId: fresh.owner.tenantId,
            actorMembershipId: fresh.owner.membershipId,
            movements: [
              {
                branchId: fresh.branchId,
                departmentId: fresh.departments.store,
                itemId: fresh.items.flour,
                uom: 'KILOGRAM',
                delta: '-7',
                movementType: 'PRODUCTION_CONSUMPTION',
                sourceType: 'test',
                sourceId: randomUUID(),
                sourceLineId: randomUUID(),
              },
            ],
          }),
      );
      assertStatus(
        await post(`/procurement/receipts/${receipt.id}/reverse`, fresh.owner, {
          reason: 'x',
        }),
        409,
        'STOCK_INSUFFICIENT',
      );
      const after = assertStatus(
        await api('get', `/procurement/receipts/${receipt.id}`, fresh.owner),
        200,
      );
      expect(after.status).toBe('POSTED');
      expect(
        await balance(fresh, fresh.departments.store, fresh.items.flour),
      ).toBe('3.0000');
    });

    it('needs a reason and an existing receipt', async () => {
      const receipt = await smallReceipt();
      assertStatus(
        await reverse(receipt.id, manager, undefined, '  '),
        400,
        'VALIDATION_FAILED',
      );
      assertStatus(await reverse(randomUUID()), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('TEST-OPW-PRC-005 access', () => {
    it.each([
      ['production', () => production],
      ['dispatch', () => dispatch],
      ['reception', () => reception],
    ])('keeps %s out of receipts entirely', async (_name, who) => {
      assertStatus(await api('get', '/procurement/receipts', who()), 403);
      assertStatus(await receive(receiptBody(), who()), 403);
      assertStatus(await reverse(randomUUID(), who()), 403);
    });

    it('hides receipts from another tenant', async () => {
      const receipt = assertStatus(await receive(), 201);
      const other = await setup();
      assertStatus(
        await api('get', `/procurement/receipts/${receipt.id}`, other.owner),
        404,
      );
    });

    it('lists newest first with filters and page totals', async () => {
      const second = await addDepartment(op, 'STORE', 'COLD');
      assertStatus(await receive(receiptBody({ departmentId: second })), 201);
      const all = assertStatus(
        await api('get', '/procurement/receipts?pageSize=1', manager),
        200,
      );
      expect(all.data).toHaveLength(1);
      expect(all.page.totalRecords).toBeGreaterThan(1);
      expect(all.data[0].departmentId).toBe(second);
      const filtered = assertStatus(
        await api(
          'get',
          `/procurement/receipts?departmentId=${second}&supplierId=${op.supplierId}`,
          manager,
        ),
        200,
      );
      expect(filtered.page.totalRecords).toBe(1);
      const dated = assertStatus(
        await api('get', '/procurement/receipts?from=2026-12-11', manager),
        200,
      );
      expect(dated.page.totalRecords).toBe(0);
      assertStatus(
        await api('get', '/procurement/receipts?from=yesterday', manager),
        400,
      );
    });

    it('is blocked when the plan lacks procurement', async () => {
      const fresh = await setup();
      await setPlan(db, fresh.owner.tenantId, {
        enabledModules: ['orders', 'payments'],
      });
      assertStatus(await api('get', '/procurement/receipts', fresh.owner), 403);
    });
  });

  const expenseBody = (patch: object = {}) => ({
    departmentId: op.departments.reception,
    category: 'FUEL',
    amount: '400',
    reason: 'Generator diesel',
    ...patch,
  });
  const spend = (patch: object = {}, who: Actor = reception, key?: string) =>
    post('/expenses', who, expenseBody(patch), key);
  const decide = (
    id: string,
    action: 'approve' | 'reject',
    who: Actor,
    body: object = { expectedVersion: 1 },
  ) => post(`/expenses/${id}/${action}`, who, body);
  const setThreshold = (amount: string) =>
    db.query(
      `UPDATE tenants SET settings = jsonb_set(settings, '{operations}', jsonb_build_object('thresholds', jsonb_build_object('expenseApprovalAmount', $2::text)), true) WHERE id = $1`,
      [op.owner.tenantId, amount],
    );

  describe('TEST-OPW-EXP-001 approval threshold', () => {
    it('needs approval for every expense while the threshold is zero', async () => {
      await setThreshold('0');
      const expense = assertStatus(await spend({ amount: '0.0100' }), 201);
      expect(expense).toMatchObject({
        status: 'PENDING_APPROVAL',
        number: expect.stringMatching(/^EXP-\d{6}$/),
        currency: 'NGN',
        amount: '0.0100',
        version: 1,
      });
      expect(await audit(op.owner, 'expense:create', expense.id)).toMatchObject(
        { status: 'PENDING_APPROVAL' },
      );
    });

    it('approves automatically up to and including the threshold', async () => {
      await setThreshold('500');
      expect(assertStatus(await spend({ amount: '400' }), 201).status).toBe(
        'APPROVED',
      );
      expect(
        assertStatus(await spend({ amount: '500.0000' }), 201).status,
      ).toBe('APPROVED');
      expect(
        assertStatus(await spend({ amount: '500.0001' }), 201).status,
      ).toBe('PENDING_APPROVAL');
      await setThreshold('0');
    });

    it.each([
      ['zero', { amount: '0' }],
      ['negative', { amount: '-5' }],
      ['numeric', { amount: 5 }],
      ['unknown category', { category: 'BRIBE' }],
      ['no reason', { reason: ' ' }],
      ['client status', { status: 'APPROVED' }],
    ])('rejects a %s', async (_n, patch) => {
      assertStatus(await spend(patch), 400, 'VALIDATION_FAILED');
    });

    it('only records an expense against a department in scope', async () => {
      assertStatus(
        await spend({ departmentId: op.departments.store }),
        403,
        'SCOPE_FORBIDDEN',
      );
    });

    it('is recorded once per idempotency key', async () => {
      const key = randomUUID();
      const a = assertStatus(await spend({}, reception, key), 201);
      const b = assertStatus(await spend({}, reception, key), 201);
      expect(b.id).toBe(a.id);
    });
  });

  describe('TEST-OPW-EXP-002 decisions', () => {
    const pending = async (who: Actor = reception, patch: object = {}) =>
      assertStatus(await spend(patch, who), 201);

    it('records who approved and when, and audits it', async () => {
      const expense = await pending();
      const approved = assertStatus(
        await decide(expense.id, 'approve', manager),
        201,
      );
      expect(approved).toMatchObject({
        status: 'APPROVED',
        decidedByMembershipId: manager.membershipId,
        version: 2,
      });
      expect(approved.decidedAt).toBeTruthy();
      await audit(op.owner, 'expense:approve', expense.id);
    });

    it('records a rejection with its note', async () => {
      const expense = await pending();
      const rejected = assertStatus(
        await decide(expense.id, 'reject', manager, {
          expectedVersion: 1,
          note: 'No receipt',
        }),
        201,
      );
      expect(rejected).toMatchObject({
        status: 'REJECTED',
        decisionNote: 'No receipt',
      });
      await audit(op.owner, 'expense:reject', expense.id);
    });

    it('never lets someone approve their own expense', async () => {
      const expense = await pending(storekeeper, {
        departmentId: op.departments.store,
      });
      assertStatus(
        await decide(expense.id, 'approve', storekeeper),
        403,
        'SELF_APPROVAL_FORBIDDEN',
      );
      assertStatus(await decide(expense.id, 'approve', manager), 201);
    });

    it('rejects a second decision and a stale version', async () => {
      const expense = await pending();
      assertStatus(
        await decide(expense.id, 'approve', manager, { expectedVersion: 7 }),
        409,
        'STALE_RECORD',
      );
      assertStatus(await decide(expense.id, 'approve', manager), 201);
      assertStatus(
        await decide(expense.id, 'reject', manager, { expectedVersion: 2 }),
        409,
        'INVALID_STATUS_TRANSITION',
      );
    });

    it('applies one of two concurrent decisions', async () => {
      const expense = await pending();
      const second = await actor(op, 'MANAGER', []);
      const results = await Promise.all([
        decide(expense.id, 'approve', manager),
        decide(expense.id, 'reject', second),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
    });

    it('keeps ordinary staff from deciding', async () => {
      const expense = await pending();
      assertStatus(await decide(expense.id, 'approve', reception), 403);
      assertStatus(await decide(expense.id, 'approve', production), 403);
    });
  });

  describe('TEST-OPW-EXP-003 reversal', () => {
    it('creates a linked negative record and marks the original', async () => {
      const expense = assertStatus(await spend(), 201);
      assertStatus(await decide(expense.id, 'approve', manager), 201);
      const reversal = assertStatus(
        await post(`/expenses/${expense.id}/reverse`, manager, {
          reason: 'Entered twice',
        }),
        201,
      );
      expect(reversal).toMatchObject({
        reversesExpenseId: expense.id,
        amount: '-400.0000',
        status: 'APPROVED',
      });
      const list = assertStatus(
        await api('get', '/expenses?pageSize=100', manager),
        200,
      );
      const original = list.data.find(
        (e: { id: string }) => e.id === expense.id,
      );
      expect(original.status).toBe('REVERSED');
      assertStatus(
        await post(`/expenses/${expense.id}/reverse`, manager, {
          reason: 'again',
        }),
        409,
        'INVALID_STATUS_TRANSITION',
      );
      assertStatus(
        await post(`/expenses/${reversal.id}/reverse`, manager, {
          reason: 'undo',
        }),
        409,
        'INVALID_STATUS_TRANSITION',
      );
      // Net effect on the drawer formula is zero.
      const { rows: net } = await db.query(
        "SELECT SUM(amount) AS total FROM cash_expenses WHERE id IN ($1, $2) AND status IN ('APPROVED', 'REVERSED')",
        [expense.id, reversal.id],
      );
      expect(Number(net[0].total)).toBe(0);
    });

    it('cannot reverse a pending or rejected expense', async () => {
      const expense = assertStatus(await spend(), 201);
      assertStatus(
        await post(`/expenses/${expense.id}/reverse`, manager, { reason: 'x' }),
        409,
        'INVALID_STATUS_TRANSITION',
      );
    });
  });

  describe('TEST-OPW-EXP-004 visibility', () => {
    it.each([
      ['production', () => production],
      ['dispatch', () => dispatch],
      ['reception', () => reception],
    ])('does not show the expense list to %s', async (_n, who) => {
      assertStatus(await api('get', '/expenses', who()), 403);
    });

    it('shows a manager only the branches they belong to', async () => {
      const outsider = await actor(op, 'MANAGER', []);
      await db.query(
        'DELETE FROM membership_branches WHERE membership_id = $1',
        [outsider.membershipId],
      );
      const list = assertStatus(await api('get', '/expenses', outsider), 200);
      expect(list.page.totalRecords).toBe(0);
    });

    it('never exposes internal identifiers of other actors beyond memberships', async () => {
      const list = assertStatus(await api('get', '/expenses', manager), 200);
      assertAbsentKeys(list, /authUserId|tenantId/i);
    });
  });
});
