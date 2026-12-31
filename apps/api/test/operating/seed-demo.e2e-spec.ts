/** @file The optional operating demo data set must be consistent and safe to re-run. */
import { drizzle } from 'drizzle-orm/node-postgres';
import { describe, expect, it } from 'vitest';
import { seedOperatingDemo } from '../../src/database/seed/operating-demo.js';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp } from './fixtures.js';

describe('Operating demo seed', () => {
  const { api, db, tenant, ledgerMismatches } = operatingApp();

  it('gives a business usable stock, a reconciled ledger and the plan to use it', async () => {
    const owner = await tenant();
    const target = {
      tenantId: owner.tenantId,
      branchId: owner.branchId,
      membershipId: owner.membershipId,
    };
    const connection = drizzle(process.env.DATABASE_MIGRATION_URL!);
    await seedOperatingDemo(connection, target);
    await seedOperatingDemo(connection, target);
    await connection.$client.end();

    expect(await ledgerMismatches(owner.tenantId)).toEqual([]);
    const receipts = assertStatus(
      await api('get', '/procurement/receipts', owner),
      200,
    );
    expect(receipts.page.totalRecords).toBe(1);
    const balances = assertStatus(
      await api('get', '/inventory/balances?pageSize=100', owner),
      200,
    );
    expect(
      balances.data
        .map(
          (b: { itemName: string; quantity: string }) =>
            `${b.itemName} ${b.quantity}`,
        )
        .sort(),
    ).toEqual([
      'Butter Croissant 40.0000',
      'Family Loaf 40.0000',
      'Flour 200.0000',
      'Meat Pie 40.0000',
      'Sourdough Boule 40.0000',
      'Sugar 50.0000',
    ]);
    // Numbering carries on from the seeded documents.
    const items = assertStatus(
      await api('get', '/items?pageSize=100', owner),
      200,
    );
    const flour = items.data.find((i: { name: string }) => i.name === 'Flour');
    const { rows } = await db.query(
      'SELECT id FROM suppliers WHERE tenant_id = $1',
      [owner.tenantId],
    );
    const { rows: store } = await db.query(
      "SELECT id FROM departments WHERE tenant_id = $1 AND type = 'STORE'",
      [owner.tenantId],
    );
    const next = assertStatus(
      await api('post', '/procurement/receipts', owner)
        .set('Idempotency-Key', 'demo-next')
        .send({
          supplierId: rows[0].id,
          departmentId: store[0].id,
          supplierReference: 'N',
          receivedOn: '2026-12-10',
          lines: [{ itemId: flour.id, quantity: '1', unitCost: '1' }],
        }),
      201,
    );
    expect(next.number).toBe('RCV-000002');
  });
});
