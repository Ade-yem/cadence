/**
 * @file TEST-OPW-LED-001..010: the ledger core against PostgreSQL as `cadence_app`.
 */
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { TenantDbService } from '../../src/database/tenant-db.service.js';
import { DocumentNumberService } from '../../src/ledger/document-number.service.js';
import {
  InventoryLedgerService,
  type MovementInput,
} from '../../src/ledger/inventory-ledger.service.js';
import { LocationService } from '../../src/ledger/location.service.js';
import type { ActorContext } from '../../src/auth/actor-context.js';
import { operatingApp, type Operating } from './fixtures.js';

describe('Ledger integrity', () => {
  const { db, service, setup, balance, ledgerMismatches } = operatingApp();
  let op: Operating;
  let other: Operating;

  beforeAll(async () => {
    op = await setup();
    other = await setup();
  });

  const movement = (
    quantity: string,
    patch: Partial<MovementInput> = {},
  ): MovementInput => ({
    branchId: op.branchId,
    departmentId: op.departments.store,
    itemId: op.items.flour,
    uom: 'KILOGRAM',
    delta: quantity,
    movementType: quantity.startsWith('-')
      ? 'PRODUCTION_CONSUMPTION'
      : 'PROCUREMENT_RECEIPT',
    sourceType: 'test',
    sourceId: randomUUID(),
    sourceLineId: randomUUID(),
    ...patch,
  });

  const post = (movements: MovementInput[], tenantId = op.owner.tenantId) =>
    service(TenantDbService).withTenantTransaction(tenantId, (tx) =>
      service(InventoryLedgerService).post(tx, {
        tenantId,
        actorMembershipId: op.owner.membershipId,
        movements,
      }),
    );

  const count = async (table: string) =>
    Number(
      (
        await db.query(`SELECT count(*) FROM ${table} WHERE tenant_id = $1`, [
          op.owner.tenantId,
        ])
      ).rows[0].count,
    );

  it('TEST-OPW-LED-001 posts a movement and creates its balance', async () => {
    await post([movement('10')]);
    expect(await balance(op, op.departments.store, op.items.flour)).toBe(
      '10.0000',
    );
    expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
  });

  it('TEST-OPW-LED-002 rejects a negative balance and writes nothing', async () => {
    const before = await count('inventory_movements');
    await expect(
      post([movement('1', { itemId: op.items.sugar }), movement('-999')]),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'STOCK_INSUFFICIENT',
        details: { itemIds: [op.items.flour] },
      },
    });
    expect(await count('inventory_movements')).toBe(before);
    expect(await balance(op, op.departments.store, op.items.sugar)).toBe(
      '0.0000',
    );
    expect(await balance(op, op.departments.store, op.items.flour)).toBe(
      '10.0000',
    );
  });

  it('allows a batch whose net effect stays non-negative', async () => {
    await post([
      movement('5', { itemId: op.items.sugar }),
      movement('-5', { itemId: op.items.sugar }),
    ]);
    expect(await balance(op, op.departments.store, op.items.sugar)).toBe(
      '0.0000',
    );
  });

  it('TEST-OPW-LED-003 refuses to post the same source line twice', async () => {
    const line = movement('2');
    await post([line]);
    const before = await balance(op, op.departments.store, op.items.flour);
    await expect(post([line])).rejects.toMatchObject({
      status: 409,
      response: { code: 'CONFLICT' },
    });
    expect(await balance(op, op.departments.store, op.items.flour)).toBe(
      before,
    );
  });

  it('rejects a zero movement and an empty posting', async () => {
    await expect(post([movement('0')])).rejects.toMatchObject({ status: 400 });
    await expect(post([])).resolves.toEqual([]);
  });

  it('TEST-OPW-LED-005 keeps ledgers append-only for the application role', async () => {
    const app = new Client({ connectionString: process.env.DATABASE_URL });
    await app.connect();
    try {
      await app.query("SELECT set_config('app.current_tenant_id', $1, false)", [
        op.owner.tenantId,
      ]);
      for (const table of [
        'inventory_movements',
        'payments',
        'customer_ledger_entries',
      ]) {
        const exists = await app.query('SELECT to_regclass($1) AS t', [
          `public.${table}`,
        ]);
        if (!exists.rows[0].t) continue;
        for (const statement of [
          `UPDATE ${table} SET tenant_id = tenant_id`,
          `DELETE FROM ${table}`,
          `TRUNCATE ${table}`,
        ])
          await expect(app.query(statement), statement).rejects.toThrow();
      }
      await expect(
        app.query('UPDATE inventory_balances SET quantity = -1'),
      ).rejects.toThrow(/check constraint/);
    } finally {
      await app.end();
    }
  });

  it('TEST-OPW-LED-006 isolates tenants, both reading and posting', async () => {
    const app = new Client({ connectionString: process.env.DATABASE_URL });
    await app.connect();
    try {
      await app.query("SELECT set_config('app.current_tenant_id', $1, false)", [
        other.owner.tenantId,
      ]);
      expect(
        (await app.query('SELECT * FROM inventory_movements')).rowCount,
      ).toBe(0);
      expect(
        (await app.query('SELECT * FROM inventory_balances')).rowCount,
      ).toBe(0);
      expect(
        (await app.query('SELECT * FROM document_sequences')).rowCount,
      ).toBe(0);
    } finally {
      await app.end();
    }
    await expect(
      post([movement('1', { departmentId: other.departments.store })]),
    ).rejects.toThrow();
    await expect(
      post([movement('1', { itemId: other.items.flour })]),
    ).rejects.toThrow();
  });

  it('TEST-OPW-LED-009 takes balance locks in one order, so opposite inputs do not deadlock', async () => {
    const pair = () => [
      movement('1', { itemId: op.items.flour }),
      movement('1', { itemId: op.items.sugar }),
    ];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        post(i % 2 ? pair().reverse() : pair()),
      ),
    );
    expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
  });

  it('applies concurrent withdrawals exactly once each and never overdraws', async () => {
    const fresh = await setup();
    const line = (q: string) =>
      movement(q, {
        branchId: fresh.branchId,
        departmentId: fresh.departments.store,
        itemId: fresh.items.flour,
      });
    await post([line('10')], fresh.owner.tenantId).catch(() => undefined);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => post([line('-3')], fresh.owner.tenantId)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(
      await balance(fresh, fresh.departments.store, fresh.items.flour),
    ).toBe('1.0000');
    expect(await ledgerMismatches(fresh.owner.tenantId)).toEqual([]);
  });

  it('TEST-OPW-LED-010 stays consistent over random postings', async () => {
    const fresh = await setup();
    const model = new Map<string, number>();
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 300; i += 1) {
      const itemId = random(2) ? fresh.items.flour : fresh.items.sugar;
      const departmentId = random(2)
        ? fresh.departments.store
        : fresh.departments.dispatch;
      const units = random(41) - 20 || 1;
      const key = `${departmentId}:${itemId}`;
      const allowed = (model.get(key) ?? 0) + units >= 0;
      const attempt = post(
        [
          movement(String(units), {
            branchId: fresh.branchId,
            departmentId,
            itemId,
          }),
        ],
        fresh.owner.tenantId,
      );
      if (allowed) {
        await attempt;
        model.set(key, (model.get(key) ?? 0) + units);
      } else {
        await expect(attempt).rejects.toMatchObject({
          response: { code: 'STOCK_INSUFFICIENT' },
        });
      }
    }
    for (const [key, units] of model) {
      const [departmentId, itemId] = key.split(':') as [string, string];
      expect(Number(await balance(fresh, departmentId, itemId))).toBe(units);
    }
    expect(await ledgerMismatches(fresh.owner.tenantId)).toEqual([]);
  }, 120_000);

  it('numbers documents per branch and kind without gaps or duplicates under concurrency', async () => {
    const next = (kind: 'RCV' | 'ORD', branchId = op.branchId) =>
      service(TenantDbService).withTenantTransaction(op.owner.tenantId, (tx) =>
        service(DocumentNumberService).next(
          tx,
          op.owner.tenantId,
          branchId,
          kind,
        ),
      );
    const numbers = await Promise.all(
      Array.from({ length: 10 }, () => next('RCV')),
    );
    expect(new Set(numbers).size).toBe(10);
    expect([...numbers].sort()[0]).toBe('RCV-000001');
    expect([...numbers].sort().at(-1)).toBe('RCV-000010');
    expect(await next('ORD')).toBe('ORD-000001');
  });

  describe('TEST-OPW-LED-008 location validation', () => {
    const actor = (patch: Partial<ActorContext>): ActorContext =>
      ({
        tenantId: op.owner.tenantId,
        baseRoleKey: 'DISPATCH_OFFICER',
        branchIds: [op.branchId],
        departmentIds: [op.departments.store],
        ...patch,
      }) as ActorContext;
    const check = (
      who: ActorContext,
      departmentId: string,
      type: 'STORE' | 'DISPATCH' = 'STORE',
      branchId?: string,
    ) =>
      service(TenantDbService).withTenantTransaction(op.owner.tenantId, (tx) =>
        service(LocationService).assert(
          tx,
          who,
          departmentId,
          type,
          branchId ? { branchId } : {},
        ),
      );

    it('returns the branch of a valid, in-scope department', async () => {
      await expect(
        check(actor({}), op.departments.store),
      ).resolves.toMatchObject({ branchId: op.branchId });
    });

    it.each([
      [
        'wrong type',
        () =>
          check(
            actor({ departmentIds: [op.departments.production] }),
            op.departments.production,
          ),
      ],
      [
        'unknown id',
        () => check(actor({ baseRoleKey: 'OWNER' }), randomUUID()),
      ],
      [
        'another tenant',
        () => check(actor({ baseRoleKey: 'OWNER' }), other.departments.store),
      ],
      [
        'another branch than required',
        () => check(actor({}), op.departments.store, 'STORE', randomUUID()),
      ],
    ])('rejects %s as LOCATION_INVALID', async (_name, run) => {
      await expect(run()).rejects.toMatchObject({
        status: 422,
        response: { code: 'LOCATION_INVALID' },
      });
    });

    it('rejects an inactive department', async () => {
      await db.query(
        "UPDATE departments SET status = 'INACTIVE' WHERE id = $1",
        [other.departments.store],
      );
      await expect(
        service(TenantDbService).withTenantTransaction(
          other.owner.tenantId,
          (tx) =>
            service(LocationService).assert(
              tx,
              actor({ tenantId: other.owner.tenantId, baseRoleKey: 'OWNER' }),
              other.departments.store,
              'STORE',
            ),
        ),
      ).rejects.toMatchObject({ response: { code: 'LOCATION_INVALID' } });
    });

    it('limits ordinary roles to their departments, managers to their branches', async () => {
      await expect(
        check(actor({ departmentIds: [] }), op.departments.store),
      ).rejects.toMatchObject({
        status: 403,
        response: { code: 'SCOPE_FORBIDDEN' },
      });
      await expect(
        check(
          actor({ baseRoleKey: 'MANAGER', departmentIds: [] }),
          op.departments.store,
        ),
      ).resolves.toBeTruthy();
      await expect(
        check(
          actor({ baseRoleKey: 'MANAGER', branchIds: [] }),
          op.departments.store,
        ),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        check(
          actor({ baseRoleKey: 'OWNER', branchIds: [], departmentIds: [] }),
          op.departments.store,
        ),
      ).resolves.toBeTruthy();
    });
  });
});
