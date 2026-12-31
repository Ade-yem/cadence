/**
 * @file Optional demo data for the operating workflows: materials, products, opening stock and
 * customers with credit. Run with `SEED_OPERATING_DEMO=1`. Safe to run again.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { extractRows } from '../database.types.js';
import * as schema from '../schema/index.js';

export interface DemoTarget {
  tenantId: string;
  branchId: string;
  membershipId: string;
}

const MODULES = [
  'inventory',
  'sales',
  'orders',
  'procurement',
  'production',
  'payments',
  'credits',
];

export async function seedOperatingDemo(
  db: NodePgDatabase,
  { tenantId, branchId, membershipId }: DemoTarget,
) {
  await db.transaction(async (tx) => {
    const departments = await tx
      .select()
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, tenantId),
          eq(schema.departments.branchId, branchId),
        ),
      );
    const department = (type: string) => {
      const found = departments.find((d) => d.type === type);
      if (!found) throw new Error(`The demo needs a ${type} department.`);
      return found.id;
    };

    const [existing] = await tx
      .select({ id: schema.procurementReceipts.id })
      .from(schema.procurementReceipts)
      .where(
        and(
          eq(schema.procurementReceipts.tenantId, tenantId),
          eq(schema.procurementReceipts.supplierReference, 'DEMO-OPENING'),
        ),
      );
    if (existing) return;

    // A plan that includes procurement and production.
    const [plan] = await tx
      .insert(schema.subscriptionPlans)
      .values({
        code: 'DEMO_OPERATIONS',
        name: 'Operations demo',
        tier: 'ENTERPRISE',
        priceAmount: '0.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 5,
        maxDepartments: 20,
        maxStaff: 30,
        enabledModules: MODULES,
        active: false,
      })
      .onConflictDoUpdate({
        target: schema.subscriptionPlans.code,
        set: { enabledModules: MODULES },
      })
      .returning();
    await tx.execute(sql`
      INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, current_period_start, current_period_end)
      VALUES (${tenantId}, ${plan!.id}, 'ACTIVE', now(), now() + interval '365 days')
      ON CONFLICT (tenant_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, status = 'ACTIVE'
    `);

    const item = async (
      sku: string,
      name: string,
      itemType: string,
      uom: string,
      sellingPrice?: string,
    ) => {
      const [row] = await tx
        .insert(schema.catalogItems)
        .values({
          tenantId,
          sku,
          name,
          normalizedName: name.toLowerCase(),
          itemType,
          uom,
          sellingPrice,
          currency: 'NGN',
        })
        .onConflictDoUpdate({
          target: [schema.catalogItems.tenantId, schema.catalogItems.sku],
          set: { name },
        })
        .returning();
      return row!;
    };
    const flour = await item('DEMO-FLOUR', 'Flour', 'RAW_MATERIAL', 'KILOGRAM');
    const sugar = await item('DEMO-SUGAR', 'Sugar', 'RAW_MATERIAL', 'KILOGRAM');
    const products = [];
    for (const [sku, name, price] of [
      ['DEMO-LOAF', 'Family Loaf', '1200.0000'],
      ['DEMO-SOURDOUGH', 'Sourdough Boule', '2500.0000'],
      ['DEMO-CROISSANT', 'Butter Croissant', '450.0000'],
      ['DEMO-PIE', 'Meat Pie', '700.0000'],
    ] as const)
      products.push(await item(sku, name, 'FINISHED_GOOD', 'EACH', price));

    const [supplier] = await tx
      .insert(schema.suppliers)
      .values({ tenantId, name: 'Demo Mill', normalizedName: 'demo mill' })
      .returning();
    await tx.insert(schema.customers).values(
      [
        { displayName: 'Demo Corner Shop', phone: '0800 555 0141' },
        { displayName: 'Grand Cafe', phone: '0800 555 0142' },
      ].map((customer) => ({
        ...customer,
        tenantId,
        normalizedName: customer.displayName.toLowerCase(),
        creditCeiling: '50000.0000',
        currency: 'NGN',
      })),
    );

    const number = async (kind: string) => {
      const result = await tx.execute(sql`
        INSERT INTO document_sequences (tenant_id, branch_id, kind, next_value)
        VALUES (${tenantId}, ${branchId}, ${kind}, 2)
        ON CONFLICT (tenant_id, branch_id, kind) DO UPDATE SET next_value = document_sequences.next_value + 1
        RETURNING next_value - 1 AS value
      `);
      return `${kind}-${String(extractRows<{ value: number }>(result)[0]!.value).padStart(6, '0')}`;
    };
    /** A movement and its balance, written together as the ledger service would. */
    const move = async (
      departmentId: string,
      itemId: string,
      uom: string,
      quantity: string,
      movementType: string,
      sourceType: string,
      sourceId: string,
      sourceLineId: string,
    ) => {
      await tx.insert(schema.inventoryMovements).values({
        tenantId,
        branchId,
        departmentId,
        itemId,
        uom,
        quantityDelta: quantity,
        movementType,
        sourceType,
        sourceId,
        sourceLineId,
        createdByMembershipId: membershipId,
      });
      await tx
        .insert(schema.inventoryBalances)
        .values({ tenantId, departmentId, itemId, quantity })
        .onConflictDoUpdate({
          target: [
            schema.inventoryBalances.tenantId,
            schema.inventoryBalances.departmentId,
            schema.inventoryBalances.itemId,
          ],
          set: {
            quantity: sql`${schema.inventoryBalances.quantity} + ${quantity}`,
          },
        });
    };

    const store = department('STORE');
    const lines = [
      {
        item: flour,
        quantity: '200.0000',
        unitCost: '900.0000',
        lineTotal: '180000.0000',
      },
      {
        item: sugar,
        quantity: '50.0000',
        unitCost: '1100.0000',
        lineTotal: '55000.0000',
      },
    ];
    const [receipt] = await tx
      .insert(schema.procurementReceipts)
      .values({
        tenantId,
        branchId,
        departmentId: store,
        supplierId: supplier!.id,
        number: await number('RCV'),
        supplierReference: 'DEMO-OPENING',
        receivedOn: new Date().toISOString().slice(0, 10),
        totalAmount: '235000.0000',
        currency: 'NGN',
        createdByMembershipId: membershipId,
      })
      .returning();
    for (const line of lines) {
      const [saved] = await tx
        .insert(schema.procurementReceiptLines)
        .values({
          tenantId,
          receiptId: receipt!.id,
          itemId: line.item.id,
          quantity: line.quantity,
          unitCost: line.unitCost,
          lineTotal: line.lineTotal,
        })
        .returning();
      await move(
        store,
        line.item.id,
        line.item.uom,
        line.quantity,
        'PROCUREMENT_RECEIPT',
        'procurement_receipt',
        receipt!.id,
        saved!.id,
      );
    }

    const dispatch = department('DISPATCH');
    for (const product of products) {
      const [adjustment] = await tx
        .insert(schema.inventoryAdjustments)
        .values({
          tenantId,
          branchId,
          departmentId: dispatch,
          itemId: product.id,
          number: await number('ADJ'),
          quantityDelta: '40.0000',
          reason: 'Demo opening stock',
          createdByMembershipId: membershipId,
        })
        .returning();
      await move(
        dispatch,
        product.id,
        product.uom,
        '40.0000',
        'ADJUSTMENT',
        'inventory_adjustment',
        adjustment!.id,
        adjustment!.id,
      );
    }
  });
}
