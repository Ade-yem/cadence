/**
 * @file Fills a tenant with realistic operating data so every client-admin page (Inventory,
 * Procurement, Production, Orders, Sales, Payments, Credits, Overview alerts) has something to
 * review. Needs the API running and the staff from `seed-staff.ts`.
 *
 * It drives the real HTTP API as Adeyinka, Adeola, Adedayo and Kamal, so stock, cash and credit
 * ledgers are written by the same code paths as production. Every request carries a fixed
 * idempotency key, so running it again replays instead of duplicating.
 *
 *   TENANT_NAME="Adeh Labs" pnpm --filter @repo/api exec tsx scripts/seed-admin-review.ts
 *
 * Optional: API_URL (default http://localhost:3000), STAFF_PASSWORD, DATABASE_MIGRATION_URL.
 */
import 'dotenv/config';
import { Pool } from 'pg';

const API = `${process.env.API_URL ?? 'http://localhost:3000'}`;
const PASSWORD = process.env.STAFF_PASSWORD ?? 'CadenceStaff123!';
const TENANT_NAME = process.env.TENANT_NAME ?? 'Adeh Labs';
const MODULES = [
  'inventory',
  'sales',
  'orders',
  'procurement',
  'production',
  'payments',
  'credits',
];

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

interface Actor {
  name: string;
  cookie: string;
}

const pool = new Pool({
  connectionString:
    process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL,
});

async function signIn(name: string, email: string): Promise<Actor> {
  const response = await fetch(`${API}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: API },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!response.ok)
    throw new Error(
      `Could not sign in ${email} (${response.status}). Run seed-staff.ts first.`,
    );
  const cookie = response.headers.getSetCookie()[0]!.split(';')[0]!;
  return { name, cookie };
}

let tenantId = '';

async function call(
  who: Actor,
  method: 'GET' | 'POST',
  path: string,
  body?: object,
  key?: string,
): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${API}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      cookie: who.cookie,
      'x-tenant-id': tenantId,
      ...(method === 'POST' && key ? { 'idempotency-key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const get = async (who: Actor, path: string): Promise<Json> => {
  const result = await call(who, 'GET', path);
  if (result.status !== 200)
    throw new Error(
      `${who.name} GET ${path} -> ${result.status} ${JSON.stringify(result.body)}`,
    );
  return result.body;
};

/** A write that must succeed. The key makes a re-run replay it. */
const send = async (
  who: Actor,
  path: string,
  key: string,
  body: object = {},
): Promise<Json> => {
  const result = await call(who, 'POST', path, body, `admin-review:${key}`);
  if (result.status >= 300)
    throw new Error(
      `${who.name} POST ${path} -> ${result.status} ${JSON.stringify(result.body)}`,
    );
  return result.body;
};

/** A write the API should refuse. Shows that the rule holds. */
const expectRefused = async (
  who: Actor,
  path: string,
  key: string,
  body: object,
  label: string,
) => {
  const result = await call(who, 'POST', path, body, `admin-review:${key}`);
  if (result.status < 400)
    throw new Error(`${label} was accepted but should be refused.`);
  console.log(
    `  refused as expected: ${label} (${result.body?.code ?? result.status})`,
  );
};

/** Finds a row by a field in the first page of a list, or creates it. */
async function ensure(
  who: Actor,
  path: string,
  match: (row: Json) => boolean,
  body: object,
  key: string,
): Promise<Json> {
  const listing = await get(who, `${path}?pageSize=100`);
  const rows: Json[] = Array.isArray(listing) ? listing : listing.data;
  return rows.find(match) ?? (await send(who, path, key, body));
}

const today = () => new Date().toISOString().slice(0, 10);
const step = (text: string) => console.log(`\n${text}`);

async function main() {
  const {
    rows: [tenant],
  } = await pool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE name = $1',
    [TENANT_NAME],
  );
  if (!tenant) throw new Error(`Tenant "${TENANT_NAME}" not found.`);
  tenantId = tenant.id;

  step('Preparing the tenant (plan, thresholds, credit rules)');
  // Only the owner can change these through the API, and the demo owner has no password.
  const {
    rows: [plan],
  } = await pool.query<{ id: string }>(
    `INSERT INTO subscription_plans (code, name, tier, price_amount, currency, interval, max_branches, max_departments, max_staff, enabled_modules, active)
     VALUES ('DEMO_OPERATIONS', 'Operations demo', 'ENTERPRISE', '0.00', 'NGN', 'MONTHLY', 5, 20, 30, $1::text[], false)
     ON CONFLICT (code) DO UPDATE SET enabled_modules = EXCLUDED.enabled_modules
     RETURNING id`,
    [MODULES],
  );
  await pool.query(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, current_period_start, current_period_end)
     VALUES ($1, $2, 'ACTIVE', now(), now() + interval '365 days')
     ON CONFLICT (tenant_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, status = 'ACTIVE'`,
    [tenantId, plan!.id],
  );
  await pool.query(
    `UPDATE tenants SET settings = jsonb_set(
       COALESCE(settings, '{}'::jsonb), '{operations}',
       COALESCE(settings -> 'operations', '{}'::jsonb) || $2::jsonb) WHERE id = $1`,
    [
      tenantId,
      JSON.stringify({
        settingsVersion: 1,
        // Expenses above this wait for a manager; at or below it they post at once.
        thresholds: { expenseApprovalAmount: '10000.0000' },
        credit: {
          defaultCustomerCreditCeiling: '0.0000',
          maxCustomerCreditCeiling: '1000000.0000',
          blockSalesOverCeiling: true,
        },
      }),
    ],
  );

  const manager = await signIn('Adeyinka', 'adeyinka@adehlabs.test');
  const cashier = await signIn('Adeola', 'adeola@adehlabs.test');
  const baker = await signIn('Adedayo', 'adedayo@adehlabs.test');
  const dispatcher = await signIn('Kamal', 'kamal@adehlabs.test');

  const { rows: departments } = await pool.query<{ id: string; type: string }>(
    `SELECT d.id, d.type FROM departments d JOIN branches b ON b.id = d.branch_id
      WHERE d.tenant_id = $1 AND d.status = 'ACTIVE' ORDER BY b.created_at, d.created_at`,
    [tenantId],
  );
  const dept = (type: string) => {
    const found = departments.find((d) => d.type === type);
    if (!found) throw new Error(`The tenant has no ${type} department.`);
    return found.id;
  };
  const store = dept('STORE');
  const production = dept('PRODUCTION');
  const dispatch = dept('DISPATCH');
  const reception = dept('RECEPTION');

  // ── Catalogue, suppliers, customers ───────────────────────────────────────
  step('Catalogue, suppliers and customers');
  const item = (
    sku: string,
    name: string,
    itemType: string,
    uom: string,
    sellingPrice?: string,
  ) =>
    ensure(
      manager,
      '/items',
      (row) => row.sku === sku,
      { sku, name, itemType, uom, ...(sellingPrice ? { sellingPrice } : {}) },
      `item:${sku}`,
    );
  const flour = await item('REV-FLOUR', 'Flour', 'RAW_MATERIAL', 'KILOGRAM');
  const sugar = await item('REV-SUGAR', 'Sugar', 'RAW_MATERIAL', 'KILOGRAM');
  const eggs = await item('REV-EGGS', 'Eggs', 'RAW_MATERIAL', 'EACH');
  const yeast = await item('REV-YEAST', 'Yeast', 'RAW_MATERIAL', 'KILOGRAM');
  const loaf = await item(
    'REV-LOAF',
    'Family Loaf',
    'FINISHED_GOOD',
    'EACH',
    '1200.0000',
  );
  const croissant = await item(
    'REV-CROI',
    'Butter Croissant',
    'FINISHED_GOOD',
    'EACH',
    '450.0000',
  );
  const sourdough = await item(
    'REV-SOUR',
    'Sourdough Boule',
    'FINISHED_GOOD',
    'EACH',
    '2500.0000',
  );

  const supplier = (name: string) =>
    ensure(
      manager,
      '/suppliers',
      (row) => row.name === name,
      { name },
      `supplier:${name}`,
    );
  const mill = await supplier('Mill Supplies Ltd');
  const sweet = await supplier('Sweet Source');
  const farm = await supplier('Green Valley Farm');

  const customer = (displayName: string, creditCeiling: string) =>
    ensure(
      manager,
      '/customers',
      (row) => row.displayName === displayName,
      { displayName, creditCeiling },
      `customer:${displayName}`,
    );
  const grandCafe = await customer('Grand Cafe', '50000.0000');
  const cornerShop = await customer('Corner Shop', '8000.0000');
  await customer('Sunrise Hotel', '200000.0000');

  // ── Procurement ───────────────────────────────────────────────────────────
  step('Purchase orders and receipts (Store)');
  const po = (
    supplierId: string,
    key: string,
    lines: object[],
    notes: string,
  ) =>
    send(manager, '/procurement/purchase-orders', key, {
      supplierId,
      departmentId: store,
      expectedOn: today(),
      notes,
      lines,
    });
  const receive = (
    key: string,
    supplierId: string,
    reference: string,
    lines: object[],
    purchaseOrderId?: string,
  ) =>
    send(manager, '/procurement/receipts', key, {
      supplierId,
      departmentId: store,
      supplierReference: reference,
      receivedOn: today(),
      ...(purchaseOrderId ? { purchaseOrderId } : {}),
      lines,
    });

  // Fully received.
  const po1 = await po(
    mill.id,
    'po1',
    [
      { itemId: flour.id, quantity: '300', expectedUnitCost: '900' },
      { itemId: sugar.id, quantity: '100', expectedUnitCost: '1100' },
    ],
    'Weekly dry goods',
  );
  await receive(
    'rcv1',
    mill.id,
    'MILL-INV-4401',
    [
      { itemId: flour.id, quantity: '300', unitCost: '900' },
      { itemId: sugar.id, quantity: '100', unitCost: '1100' },
    ],
    po1.id,
  );

  // Partly received.
  const po2 = await po(
    farm.id,
    'po2',
    [
      { itemId: eggs.id, quantity: '600', expectedUnitCost: '60' },
      { itemId: yeast.id, quantity: '20', expectedUnitCost: '2400' },
    ],
    'Eggs and yeast',
  );
  await receive(
    'rcv2',
    farm.id,
    'GVF-0912',
    [
      { itemId: eggs.id, quantity: '360', unitCost: '60' },
      { itemId: yeast.id, quantity: '5', unitCost: '2400' },
    ],
    po2.id,
  );

  // Still open, and one cancelled.
  await po(
    sweet.id,
    'po3',
    [{ itemId: sugar.id, quantity: '80', expectedUnitCost: '1150' }],
    'Open order, nothing delivered',
  );
  const po4 = await po(
    sweet.id,
    'po4',
    [{ itemId: flour.id, quantity: '50', expectedUnitCost: '950' }],
    'Raised by mistake',
  );
  await send(
    manager,
    `/procurement/purchase-orders/${po4.id}/cancel`,
    'po4-cancel',
    {
      reason: 'Duplicate of the Mill Supplies order',
      expectedVersion: po4.version ?? 1,
    },
  );

  // A walk-in delivery that was keyed wrongly and then reversed.
  const wrong = await receive('rcv3', sweet.id, 'SS-7781', [
    { itemId: sugar.id, quantity: '30', unitCost: '1150' },
  ]);
  await send(
    manager,
    `/procurement/receipts/${wrong.id}/reverse`,
    'rcv3-reverse',
    {
      reason: 'Delivery note was for another branch',
    },
  );

  // ── Production and transfers ──────────────────────────────────────────────
  step('Production batches and transfers');
  const record = (
    key: string,
    materials: object[],
    outputs: object[],
    wasteLines?: object[],
  ) =>
    send(baker, '/production/batches', key, {
      departmentId: production,
      sourceDepartmentId: store,
      materials,
      outputs,
      ...(wasteLines ? { waste: wasteLines } : {}),
    });
  /** Records a batch and sends it to Dispatch. */
  const batch = async (...args: Parameters<typeof record>) => {
    const recorded = await record(...args);
    return send(
      baker,
      `/production/batches/${recorded.id}/send`,
      `${args[0]}-send`,
      { destinationDepartmentId: dispatch },
    );
  };

  const b1 = await batch(
    'batch1',
    [
      { itemId: flour.id, quantity: '60' },
      { itemId: sugar.id, quantity: '6' },
      { itemId: yeast.id, quantity: '1' },
    ],
    [{ itemId: loaf.id, quantity: '110', expectedQuantity: '120' }],
    [
      {
        itemId: loaf.id,
        quantity: '4',
        reason: 'BURNT',
        note: 'Oven 2 ran hot',
      },
    ],
  );
  const b2 = await batch(
    'batch2',
    [
      { itemId: flour.id, quantity: '30' },
      { itemId: eggs.id, quantity: '120' },
      { itemId: sugar.id, quantity: '4' },
    ],
    [{ itemId: croissant.id, quantity: '90', expectedQuantity: '90' }],
  );
  // Uses every yeast left, so Yeast shows as out of stock.
  const b3 = await batch(
    'batch3',
    [
      { itemId: flour.id, quantity: '25' },
      { itemId: yeast.id, quantity: '4' },
    ],
    [{ itemId: sourdough.id, quantity: '30', expectedQuantity: '32' }],
  );
  // Reversed before it is sent.
  const b4 = await record(
    'batch4',
    [{ itemId: flour.id, quantity: '10' }],
    [{ itemId: loaf.id, quantity: '20', expectedQuantity: '20' }],
  );
  await send(
    manager,
    `/production/batches/${b4.id}/reverse`,
    'batch4-reverse',
    {
      reason: 'Wrong recipe was loaded',
    },
  );
  // Batch 5 stays pending in Dispatch's queue.
  await batch(
    'batch5',
    [{ itemId: flour.id, quantity: '15' }],
    [{ itemId: loaf.id, quantity: '30', expectedQuantity: '30' }],
  );

  step('Dispatch accepts incoming stock');
  const pending: Json[] = (await get(dispatcher, '/transfers/pending')).data;
  /** Accepts a transfer once. A re-run finds it already accepted and moves on. */
  const accept = async (
    transferId: string,
    key: string,
    count: string,
    reason?: string,
  ) => {
    const found = pending.find((t) => t.id === transferId);
    if (!found) return console.log(`  ${key}: already accepted`);
    const lines = found.lines.map((l: Json) => ({
      lineId: l.id,
      acceptedQuantity: count,
    }));
    if (!reason)
      return send(dispatcher, `/transfers/${found.id}/accept`, key, { lines });
    // The API locks a first count, so show that a bare mismatch is refused before the reason.
    await expectRefused(
      dispatcher,
      `/transfers/${found.id}/accept`,
      `${key}-noreason`,
      { lines },
      `a different count without a reason (${key})`,
    );
    return send(dispatcher, `/transfers/${found.id}/accept`, key, {
      lines,
      reason,
    });
  };
  // Batches 1 and 2 are counted short, which raises two incidents. Batch 3 matches exactly.
  await accept(
    b1.transfer.id,
    'accept1-reason',
    '106',
    'Four loaves squashed in the crate',
  );
  await accept(
    b2.transfer.id,
    'accept2',
    '84',
    'Two trays were crushed on the trolley',
  );
  await accept(b3.transfer.id, 'accept3', '30');

  // ── Orders, payments and credit ───────────────────────────────────────────
  step('Orders, payments and credit (Reception)');
  const order = (key: string, body: object) =>
    send(cashier, '/orders', key, { departmentId: reception, ...body });

  // Cash and transfer, pushed and fulfilled.
  const o1 = await order('order1', {
    lines: [
      { itemId: loaf.id, quantity: '4' },
      { itemId: croissant.id, quantity: '6' },
    ],
    tenders: [
      { tenderType: 'CASH', amount: '3000' },
      { tenderType: 'TRANSFER', amount: '4500', bankReference: 'FT-2210045' },
    ],
  });
  await send(cashier, `/orders/${o1.id}/push`, 'order1-push');
  await send(dispatcher, `/orders/${o1.id}/fulfill`, 'order1-fulfill');

  // Part debt for Grand Cafe, fulfilled. A repayment follows.
  const o2 = await order('order2', {
    customerId: grandCafe.id,
    lines: [
      { itemId: sourdough.id, quantity: '6' },
      { itemId: loaf.id, quantity: '10' },
    ],
    tenders: [
      { tenderType: 'CASH', amount: '7000' },
      { tenderType: 'DEBT', amount: '20000' },
    ],
  });
  await send(cashier, `/orders/${o2.id}/push`, 'order2-push');
  await send(dispatcher, `/orders/${o2.id}/fulfill`, 'order2-fulfill');
  await send(cashier, `/customers/${grandCafe.id}/repayments`, 'repay1', {
    departmentId: reception,
    amount: '8000',
    tenderType: 'TRANSFER',
    bankReference: 'FT-2210112',
  });

  // Corner Shop: debt within its ceiling, then one that would exceed it.
  const o3 = await order('order3', {
    customerId: cornerShop.id,
    lines: [{ itemId: croissant.id, quantity: '12' }],
    tenders: [{ tenderType: 'DEBT', amount: '5400' }],
  });
  await send(cashier, `/orders/${o3.id}/push`, 'order3-push');
  await expectRefused(
    cashier,
    '/orders',
    'order-over-ceiling',
    {
      departmentId: reception,
      customerId: cornerShop.id,
      lines: [{ itemId: sourdough.id, quantity: '4' }],
      tenders: [{ tenderType: 'DEBT', amount: '10000' }],
    },
    'debt above the Corner Shop credit ceiling',
  );

  // Pushed and waiting for Dispatch to fulfil.
  const o4 = await order('order4', {
    lines: [{ itemId: loaf.id, quantity: '8' }],
    tenders: [{ tenderType: 'CASH', amount: '9600' }],
  });
  await send(cashier, `/orders/${o4.id}/push`, 'order4-push');

  // Paid, not pushed yet.
  await order('order5', {
    lines: [{ itemId: sourdough.id, quantity: '2' }],
    tenders: [
      { tenderType: 'TRANSFER', amount: '5000', bankReference: 'FT-2210230' },
    ],
  });

  // Cancelled before pushing, with and without debt.
  const o6 = await order('order6', {
    lines: [{ itemId: loaf.id, quantity: '2' }],
    tenders: [{ tenderType: 'CASH', amount: '2400' }],
  });
  await send(cashier, `/orders/${o6.id}/cancel`, 'order6-cancel', {
    reason: 'Customer changed their mind',
  });
  const o7 = await order('order7', {
    customerId: grandCafe.id,
    lines: [{ itemId: croissant.id, quantity: '10' }],
    tenders: [{ tenderType: 'DEBT', amount: '4500' }],
  });
  await send(cashier, `/orders/${o7.id}/cancel`, 'order7-cancel', {
    reason: 'Entered against the wrong customer',
  });

  // ── Petty cash ────────────────────────────────────────────────────────────
  step('Petty cash expenses');
  const expense = (
    key: string,
    category: string,
    amount: string,
    reason: string,
    payee?: string,
  ) =>
    send(cashier, '/expenses', key, {
      departmentId: reception,
      category,
      amount,
      reason,
      ...(payee ? { payee } : {}),
    });

  // At or under the limit posts straight away.
  await expense(
    'exp1',
    'FUEL',
    '4500',
    'Diesel for the generator',
    'Total Station',
  );
  const approved = await expense(
    'exp2',
    'TRANSPORT',
    '25000',
    'Van hire for the Grand Cafe delivery',
    'Kola Logistics',
  );
  const rejected = await expense(
    'exp3',
    'REPAIRS',
    '18000',
    'Replace the oven door seal',
    'Bako Fix',
  );
  await expense('exp4', 'WAGES', '50000', 'Casual labour for the weekend rush');
  const reversed = await expense(
    'exp5',
    'SUPPLIES',
    '6000',
    'Packaging bags',
    'Pack Plus',
  );
  await send(manager, `/expenses/${approved.id}/approve`, 'exp2-approve', {
    expectedVersion: approved.version ?? 1,
    note: 'Delivery receipt attached',
  });
  await send(manager, `/expenses/${rejected.id}/reject`, 'exp3-reject', {
    expectedVersion: rejected.version ?? 1,
    note: 'Get two quotes first',
  });
  await send(manager, `/expenses/${reversed.id}/reverse`, 'exp5-reverse', {
    reason: 'Bags were returned for a refund',
  });

  // ── Stock count ───────────────────────────────────────────────────────────
  step('Dispatch stock count');
  await send(dispatcher, '/inventory/counts', 'count1', {
    departmentId: dispatch,
    lines: [
      { itemId: loaf.id, countedQuantity: '70' },
      { itemId: croissant.id, countedQuantity: '78' },
    ],
    note: 'End of day count',
  });

  console.log(`
Done for "${TENANT_NAME}". Review the client-admin pages as the owner or Adeyinka:
  Inventory   Flour, Sugar, Eggs and Yeast in Store (Yeast is at zero); loaves, croissants and boules in Dispatch
  Procurement 4 purchase orders (received, partial, open, cancelled) and receipts (one reversed)
  Production  batches 1-5 (one reversed, one with waste, one still pending transfer)
  Orders      7 orders across paid, pushed, fulfilled and cancelled
  Payments    5 expenses (approved, awaiting, rejected, reversed) and order tenders
  Credits     Grand Cafe and Corner Shop balances, aging and a repayment
  Overview    stock alert for the croissant discrepancy and for Yeast at zero
`);
}

main()
  .catch((error) => {
    console.error(
      `\nSeed failed: ${error instanceof Error ? error.message : error}`,
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
