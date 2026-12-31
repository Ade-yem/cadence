/**
 * @file Baseline regression tests for behaviour the Business Admin work must preserve.
 * Covers ADM-01.7 (TEST-ADM-007), ADM-04.3, ADM-09.3, ADM-09.4, and ADM-10.6.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Operating } from './fixtures.js';

describe('Business admin baseline regressions', () => {
  const { api, setup, actor, post } = operatingApp();
  let op: Operating;

  beforeAll(async () => {
    op = await setup();
  });

  it('TEST-ADM-007 (ADM-01.7): refuses an owner creating an order with 403 SCOPE_FORBIDDEN', async () => {
    const response = await post('/orders', op.owner, {
      departmentId: op.departments.reception,
      lines: [{ itemId: op.items.loaf, quantity: '1' }],
    });
    assertStatus(response, 403, 'SCOPE_FORBIDDEN');
  });

  it('ADM-04.3: records an approval decision with who decided and when', async () => {
    await api('patch', '/tenants/current/settings', op.owner).send({
      expectedVersion: 0,
      thresholds: { expenseApprovalAmount: '1000.0000' },
    });
    const manager = await actor(op, 'MANAGER', [op.departments.store]);
    const expense = assertStatus(
      await post('/expenses', manager, {
        departmentId: op.departments.store,
        category: 'UTILITIES',
        payee: 'Power Co',
        amount: '5000.0000',
        reason: 'Generator fuel',
      }),
      201,
    );
    expect(expense.status).toBe('PENDING_APPROVAL');

    const approved = assertStatus(
      await post(`/expenses/${expense.id}/approve`, op.owner, {
        expectedVersion: expense.version,
      }),
      201,
    );
    expect(approved.status).toBe('APPROVED');
    expect(approved.decidedByMembershipId).toBe(op.owner.membershipId);
    expect(approved.decidedAt).toBeTruthy();
  });

  it('ADM-09.3 & ADM-09.4: rejects owner-only and ceiling-exceeding permissions on custom roles', async () => {
    // Owner-only power on a Manager role
    const ownerPower = await api('post', '/roles', op.owner).send({
      code: `MGR_SUB_${randomUUID().slice(0, 6)}`,
      name: 'Manager With Billing',
      baseRoleKey: 'MANAGER',
      permissions: ['subscription:manage'],
    });
    expect([400, 403]).toContain(ownerPower.status);

    // Production must not see sales or cash
    const prodSales = await api('post', '/roles', op.owner).send({
      code: `PROD_SALES_${randomUUID().slice(0, 6)}`,
      name: 'Production Sales',
      baseRoleKey: 'PRODUCTION_SUPERVISOR',
      permissions: ['orders:read'],
    });
    expect([400, 403]).toContain(prodSales.status);

    // Reception must not see materials or production
    const recProd = await api('post', '/roles', op.owner).send({
      code: `REC_PROD_${randomUUID().slice(0, 6)}`,
      name: 'Reception Prod',
      baseRoleKey: 'RECEPTIONIST',
      permissions: ['production:read'],
    });
    expect([400, 403]).toContain(recProd.status);

    // Dispatch must not see money
    const dispMoney = await api('post', '/roles', op.owner).send({
      code: `DISP_MONEY_${randomUUID().slice(0, 6)}`,
      name: 'Dispatch Money',
      baseRoleKey: 'DISPATCH_OFFICER',
      permissions: ['payments:read'],
    });
    expect([400, 403]).toContain(dispMoney.status);
  });

  it('ADM-10.6: refuses closing the only active branch', async () => {
    const fresh = await setup();
    assertStatus(
      await api('patch', `/branches/${fresh.branchId}`, fresh.owner).send({
        status: 'INACTIVE',
      }),
      409,
    );
  });
});
