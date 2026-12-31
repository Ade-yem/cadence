/**
 * @file Shared setup for the operating-workflow E2E suites.
 */
import { randomUUID } from 'node:crypto';
import {
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from '../admin-readiness/fixtures.js';

export type Actor = {
  cookie: string;
  email: string;
  userId: string;
  tenantId: string;
  membershipId: string;
};

export interface Operating {
  owner: Tenant;
  branchId: string;
  departments: {
    store: string;
    production: string;
    dispatch: string;
    reception: string;
  };
  items: { flour: string; sugar: string; eggs: string; loaf: string };
  supplierId: string;
  customerId: string;
}

export function operatingApp() {
  const harness = readinessApp();
  const { api, db } = harness;

  async function create(owner: Tenant, path: string, body: object) {
    return assertStatus(await api('post', path, owner).send(body), 201);
  }

  async function setup(): Promise<Operating> {
    const owner = await harness.tenant();
    await setPlan(db, owner.tenantId);
    const { rows } = await db.query<{
      id: string;
      code: string;
      branch_id: string;
    }>('SELECT id, code, branch_id FROM departments WHERE tenant_id = $1', [
      owner.tenantId,
    ]);
    const dept = (code: string) => rows.find((row) => row.code === code)!.id;
    const flour = await create(owner, '/items', {
      sku: 'FLOUR',
      name: 'Flour',
      itemType: 'RAW_MATERIAL',
      uom: 'KILOGRAM',
    });
    const sugar = await create(owner, '/items', {
      sku: 'SUGAR',
      name: 'Sugar',
      itemType: 'RAW_MATERIAL',
      uom: 'KILOGRAM',
    });
    const eggs = await create(owner, '/items', {
      sku: 'EGGS',
      name: 'Eggs',
      itemType: 'RAW_MATERIAL',
      uom: 'EACH',
    });
    const loaf = await create(owner, '/items', {
      sku: 'LOAF',
      name: 'Family Loaf',
      itemType: 'FINISHED_GOOD',
      uom: 'EACH',
      sellingPrice: '1200.0000',
    });
    const supplier = await create(owner, '/suppliers', {
      name: 'Mill Supplies',
    });
    const customer = await create(owner, '/customers', {
      displayName: 'Ade Stores',
      creditCeiling: '0.0000',
    });
    await db.query('UPDATE customers SET credit_ceiling = 5000 WHERE id = $1', [
      customer.id,
    ]);
    return {
      owner,
      branchId: owner.branchId,
      departments: {
        store: dept('STORE'),
        production: dept('PROD'),
        dispatch: dept('DISP'),
        reception: dept('REC'),
      },
      items: { flour: flour.id, sugar: sugar.id, eggs: eggs.id, loaf: loaf.id },
      supplierId: supplier.id,
      customerId: customer.id,
    };
  }

  /** A member of `roleKey` in one branch (the main one by default) with the given departments. */
  async function actor(
    op: Operating,
    roleKey: string,
    departmentIds: string[],
    branchId: string = op.branchId,
  ): Promise<Actor> {
    const account = await harness.identity();
    const {
      rows: [membership],
    } = await db.query<{ id: string }>(
      `INSERT INTO tenant_memberships (tenant_id, auth_user_id, display_name, role_key, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE') RETURNING id`,
      [
        op.owner.tenantId,
        account.userId,
        `${roleKey} ${randomUUID().slice(0, 6)}`,
        roleKey,
      ],
    );
    await db.query(
      'INSERT INTO membership_branches (tenant_id, membership_id, branch_id) VALUES ($1, $2, $3)',
      [op.owner.tenantId, membership!.id, branchId],
    );
    for (const departmentId of departmentIds)
      await db.query(
        'INSERT INTO membership_departments (tenant_id, membership_id, department_id) VALUES ($1, $2, $3)',
        [op.owner.tenantId, membership!.id, departmentId],
      );
    return {
      ...account,
      tenantId: op.owner.tenantId,
      membershipId: membership!.id,
    };
  }

  async function addDepartment(
    op: Operating,
    type: string,
    code: string,
    branchId: string = op.branchId,
  ) {
    const department = await create(op.owner, '/departments', {
      branchId,
      name: code,
      code,
      type,
    });
    return department.id as string;
  }

  async function balance(
    op: Operating,
    departmentId: string,
    itemId: string,
  ): Promise<string> {
    const { rows } = await db.query<{ quantity: string }>(
      'SELECT quantity FROM inventory_balances WHERE tenant_id = $1 AND department_id = $2 AND item_id = $3',
      [op.owner.tenantId, departmentId, itemId],
    );
    return rows[0]?.quantity ?? '0.0000';
  }

  /** Rows where the cached balance differs from the sum of its movements. */
  async function ledgerMismatches(tenantId: string) {
    const { rows } = await db.query(
      `SELECT COALESCE(b.department_id, m.department_id) AS department_id, COALESCE(b.item_id, m.item_id) AS item_id,
              b.quantity, m.total
         FROM (SELECT * FROM inventory_balances WHERE tenant_id = $1) b
         FULL JOIN (SELECT department_id, item_id, SUM(quantity_delta) AS total
                      FROM inventory_movements WHERE tenant_id = $1 GROUP BY 1, 2) m
           ON m.department_id = b.department_id AND m.item_id = b.item_id
        WHERE COALESCE(b.quantity, 0) <> COALESCE(m.total, 0)`,
      [tenantId],
    );
    return rows;
  }

  /** `POST` with a fresh idempotency key unless one is supplied. */
  function post(
    path: string,
    who: { cookie: string; tenantId?: string },
    body: object = {},
    key: string = randomUUID(),
  ) {
    return api('post', path, who as never)
      .set('Idempotency-Key', key)
      .send(body);
  }

  /**
   * Provisions a second branch with its own Store, a primary Manager, a second
   * Store member in the primary Store, and a Manager of the second branch only.
   * Managers run whole branches, so isolation between them is per branch.
   */
  async function storeTeam(op: Operating) {
    const branchB = await create(op.owner, '/branches', {
      name: 'Second branch',
      code: 'BRANCH_B',
      timezone: 'Africa/Lagos',
    });
    const storeB = await addDepartment(op, 'STORE', 'STORE_B', branchB.id);
    const manager = await actor(op, 'MANAGER', [op.departments.store]);
    const secondMember = await actor(op, 'MANAGER', [op.departments.store]);
    const storeBManager = await actor(op, 'MANAGER', [storeB], branchB.id);
    return { storeB, manager, secondMember, storeBManager };
  }

  return {
    ...harness,
    setup,
    actor,
    addDepartment,
    storeTeam,
    balance,
    ledgerMismatches,
    post,
  };
}
