/**
 * @file Integration tests for Overview, Reports, and Activity CSV export.
 * Covers ADM-02.1..02.5, ADM-05.5, ADM-06.1..06.7 (TEST-ADM-008, 009, 019, 021, 027).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Operating } from './fixtures.js';

describe('Overview, Reports and Activity CSV (ADM-02, ADM-05.5, ADM-06)', () => {
  const { api, setup, actor, post } = operatingApp();
  let op: Operating;

  beforeAll(async () => {
    op = await setup();
  });

  it('TEST-ADM-008 & TEST-ADM-009: returns overview totals, setup state, and blocks unauthorized roles', async () => {
    const receptionist = await actor(op, 'RECEPTIONIST', [
      op.departments.reception,
    ]);
    assertStatus(await api('get', '/reports/overview', receptionist), 403);

    const overview = assertStatus(
      await api('get', '/reports/overview', op.owner),
      200,
    );
    expect(overview.isToday).toBe(true);
    expect(overview.money).toMatchObject({
      orderPayments: '0.0000',
      repayments: '0.0000',
      otherIncome: '0.0000',
      paidOut: '0.0000',
      net: '0.0000',
    });
    expect(Array.isArray(overview.attention)).toBe(true);
    expect(Array.isArray(overview.ordersByStatus)).toBe(true);

    // Record an income entry and confirm overview net reflects it live
    assertStatus(
      await post('/finances/income', op.owner, {
        departmentId: op.departments.store,
        payer: 'Walk-in',
        amount: '2500.0000',
        reason: 'Empty sacks sold',
        category: 'SCRAP_SALES',
        method: 'CASH',
      }),
      201,
    );
    const afterIncome = assertStatus(
      await api('get', '/reports/overview', op.owner),
      200,
    );
    expect(afterIncome.money.otherIncome).toBe('2500.0000');
    expect(afterIncome.money.net).toBe('2500.0000');
  });

  it('TEST-ADM-021 & TEST-ADM-027: returns report JSON and CSV, enforces role checks', async () => {
    const receptionist = await actor(op, 'RECEPTIONIST', [
      op.departments.reception,
    ]);
    const today = new Date().toISOString().slice(0, 10);

    assertStatus(
      await api(
        'get',
        `/reports/summary?from=${today}&to=${today}`,
        receptionist,
      ),
      403,
    );

    const report = assertStatus(
      await api(
        'get',
        `/reports/summary?from=${today}&to=${today}`,
        op.owner,
      ),
      200,
    );
    expect(report.view).toBe('summary');
    expect(report.period).toEqual({ from: today, to: today });
    expect(report.previousPeriod).toBeTruthy();
    expect(Array.isArray(report.findings)).toBe(true);

    const csv = await api(
      'get',
      `/reports/summary.csv?from=${today}&to=${today}`,
      op.owner,
    );
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['x-content-type-options']).toBe('nosniff');
    expect(csv.text).toContain('"Metric","Current","Previous"');
  });

  it('TEST-ADM-019: downloads filtered activity logs as CSV for owner', async () => {
    const csv = await api('get', '/activity/csv', op.owner);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['x-content-type-options']).toBe('nosniff');
    expect(csv.text).toContain('"Time","Department","Person","Action"');
  });
});
