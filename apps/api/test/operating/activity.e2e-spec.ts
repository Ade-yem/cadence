/**
 * @file TEST-MWP-ACT-001..003: Department activity permission gating, isolation, and keyset pagination.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Department activity (MWP-06)', () => {
  const { api, db, setup, actor, storeTeam, post } = operatingApp();

  let op: Operating;
  let manager: Actor;
  let storeBManager: Actor;
  let procOnly: Actor;

  beforeAll(async () => {
    op = await setup();
    const team = await storeTeam(op);
    manager = team.manager;
    storeBManager = team.storeBManager;

    // Create a custom role with procurement:read only (no expenses:read)
    const role = assertStatus(
      await api('post', '/roles', op.owner).send({
        code: 'PROC_READER',
        name: 'Proc Reader',
        baseRoleKey: 'MANAGER',
        permissions: ['procurement:read'],
      }),
      201,
    );
    procOnly = await actor(op, role.code, [op.departments.store]);
  });

  it('TEST-MWP-ACT-001: caller with procurement:read only sees no cash items in activity', async () => {
    assertStatus(
      await post('/procurement/receipts', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        supplierReference: 'ACT-RCV-1',
        receivedOn: '2026-12-16',
        lines: [{ itemId: op.items.flour, quantity: '5', unitCost: '850.00' }],
      }),
      201,
    );
    assertStatus(
      await post('/expenses', manager, {
        departmentId: op.departments.store,
        category: 'FUEL',
        amount: '1500',
        reason: 'Van diesel',
      }),
      201,
    );

    const feed = assertStatus(await api('get', '/activity', procOnly), 200);
    expect(
      feed.data.some((i: { type: string }) => i.type === 'RECEIPT_POSTED'),
    ).toBe(true);
    expect(
      feed.data.some((i: { type: string }) => i.type.startsWith('CASH_')),
    ).toBe(false);
  });

  it('TEST-W2R-REC-009: a purchase order names who raised it and shows no amount', async () => {
    assertStatus(
      await post('/procurement/purchase-orders', manager, {
        supplierId: op.supplierId,
        departmentId: op.departments.store,
        expectedOn: '2026-12-20',
        lines: [
          {
            itemId: op.items.flour,
            quantity: '5',
            expectedUnitCost: '850.00',
          },
        ],
      }),
      201,
    );
    const feed = assertStatus(
      await api('get', '/activity?types=PO_RAISED', manager),
      200,
    );
    expect(feed.data[0].actorName).toMatch(/^MANAGER /);
    expect(feed.data[0].amount).toBeUndefined();
    expect(feed.data[0].currency).toBeUndefined();
  });

  it('TEST-MWP-ACT-002: records in another branch are never returned', async () => {
    const feedB = assertStatus(
      await api('get', '/activity', storeBManager),
      200,
    );
    expect(feedB.data).toEqual([]);
  });

  it('TEST-MWP-ACT-002b: a manager sees every department of their own branch', async () => {
    const elsewhere = await actor(op, 'MANAGER', [op.departments.dispatch]);
    const feed = assertStatus(await api('get', '/activity', elsewhere), 200);
    expect(
      feed.data.some((i: { type: string }) => i.type === 'RECEIPT_POSTED'),
    ).toBe(true);
  });

  it('TEST-MWP-ACT-003: pages through 250 items with keyset cursor with no gaps or duplicates', async () => {
    const receiptIds: string[] = [];
    const baseTime = new Date('2026-12-16T08:00:00.000Z').getTime();
    for (let i = 0; i < 250; i += 1) {
      const id = randomUUID();
      receiptIds.push(id);
      const occurredAt = new Date(baseTime + Math.floor(i / 5) * 1000);
      await db.query(
        `INSERT INTO procurement_receipts
           (id, tenant_id, branch_id, department_id, supplier_id, number, supplier_reference, received_on, total_amount, currency, status, created_by_membership_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '2026-12-16', '100.0000', 'NGN', 'POSTED', $8, $9)`,
        [
          id,
          op.owner.tenantId,
          op.branchId,
          op.departments.store,
          op.supplierId,
          `RCV-9${String(i).padStart(5, '0')}`,
          `BULK-${i}`,
          manager.membershipId,
          occurredAt,
        ],
      );
    }

    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const url = cursor
        ? `/activity?limit=100&types=RECEIPT_POSTED&cursor=${encodeURIComponent(cursor)}`
        : '/activity?limit=100&types=RECEIPT_POSTED';
      const page = assertStatus(await api('get', url, manager), 200);
      for (const row of page.data) collected.push(row.id);
      cursor = page.page.nextCursor;
    } while (cursor !== null);

    expect(new Set(collected).size).toBe(collected.length);
    for (const id of receiptIds) {
      expect(collected).toContain(id);
    }
  });
});
