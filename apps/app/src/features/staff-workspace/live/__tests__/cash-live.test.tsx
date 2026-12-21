// @vitest-environment jsdom
/**
 * @file TEST-MWP-CASH-001..008: Redesigned Cash page against the live API.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const expense = (patch: object = {}) => ({
  id: 'ex1',
  number: 'EXP-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  category: 'FUEL',
  amount: '4500.0000',
  currency: 'NGN',
  reason: 'Diesel for van',
  payee: 'Total Station',
  reference: null,
  status: 'PENDING_APPROVAL',
  decidedByMembershipId: null,
  decidedAt: null,
  decisionNote: null,
  reversesExpenseId: null,
  shiftId: null,
  version: 1,
  createdByMembershipId: 'm-1',
  createdAt: new Date().toISOString(),
  ...patch,
});

const show = async (permissions: string[], routes: Record<string, unknown> = {}) => {
  const view = open({
    type: 'STORE',
    path: '/expenses',
    permissions,
    routes: {
      'GET /api/v1/items': page([]),
      'GET /api/v1/suppliers': page([]),
      ...routes,
    },
  });
  await screen.findByRole('heading', { name: /^cash$/i });
  return view;
};

describe('TEST-MWP-CASH-001..008', () => {
  it('TEST-MWP-CASH-001: approver with 2 pending entries sees queue oldest first above the ledger', async () => {
    await show(['expenses:read', 'expenses:approve'], {
      'GET /api/v1/expenses': page([
        expense({
          id: 'ex-newer',
          number: 'EXP-000002',
          createdAt: '2026-12-15T12:00:00.000Z',
        }),
        expense({
          id: 'ex-older',
          number: 'EXP-000001',
          createdAt: '2026-12-15T08:00:00.000Z',
        }),
      ]),
    });
    const queue = await screen.findByRole('region', { name: /needs your decision/i });
    const items = within(queue).getAllByText(/EXP-00000\d/);
    expect(items.map((el) => el.textContent)).toEqual(['EXP-000001', 'EXP-000002']);
  });

  it('TEST-MWP-CASH-002: reject without a reason is blocked inline without sending a request', async () => {
    const { posts } = await show(['expenses:read', 'expenses:approve'], {
      'GET /api/v1/expenses': page([expense()]),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Reject EXP-000001' }));
    const dialog = await screen.findByRole('dialog', { name: /reject EXP-000001/i });
    await userEvent.click(within(dialog).getByRole('button', { name: /confirm reject/i }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('TEST-MWP-CASH-003: approve with STALE_VERSION reloads row, shows message, and sends no second request', async () => {
    let getCount = 0;
    const { posts } = await show(['expenses:read', 'expenses:approve'], {
      'GET /api/v1/expenses': () => {
        getCount += 1;
        return page([expense({ version: getCount > 1 ? 2 : 1 })]);
      },
      'POST /api/v1/expenses/ex1/approve': () => {
        throw new ApiError(409, 'STALE_VERSION', 'Stale version');
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Approve EXP-000001' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/this entry changed/i);
    await waitFor(() => expect(getCount).toBeGreaterThanOrEqual(2));
    expect(posts()).toHaveLength(1);
  });

  it('TEST-MWP-CASH-004: summary strip shows exact separate totals per currency (0.1 + 0.2 = 0.30)', async () => {
    const now = new Date().toISOString();
    await show(['expenses:read'], {
      'GET /api/v1/expenses': page([
        expense({
          id: 'e1',
          number: 'EXP-000001',
          amount: '0.1',
          currency: 'NGN',
          status: 'APPROVED',
          createdAt: now,
        }),
        expense({
          id: 'e2',
          number: 'EXP-000002',
          amount: '0.2',
          currency: 'NGN',
          status: 'APPROVED',
          createdAt: now,
        }),
        expense({
          id: 'e3',
          number: 'EXP-000003',
          amount: '15.50',
          currency: 'USD',
          status: 'PENDING_APPROVAL',
          createdAt: now,
        }),
      ]),
    });
    const summary = await screen.findByRole('region', { name: /cash summary/i });
    expect((await within(summary).findAllByText(/NGN 0\.30/)).length).toBeGreaterThanOrEqual(1);
    expect(summary.textContent).toContain('USD 15.50');
  });

  it('TEST-MWP-CASH-005: record cash below threshold confirms automatic approval', async () => {
    const { posts } = await show(['expenses:read', 'expenses:create'], {
      'GET /api/v1/expenses': page([]),
      'POST /api/v1/expenses': expense({ status: 'APPROVED', amount: '500.0000' }),
    });
    await userEvent.click(screen.getByRole('button', { name: /record cash/i }));
    const dialog = await screen.findByRole('dialog', { name: /record cash/i });
    fireEvent.change(within(dialog).getByLabelText(/amount/i), { target: { value: '500' } });
    fireEvent.change(within(dialog).getByLabelText(/reason/i), { target: { value: 'Ice blocks' } });
    await userEvent.click(within(dialog).getByRole('button', { name: /record expense/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /approved automatically/i
    );
  });

  it('TEST-MWP-CASH-006: non-approver sees no queue and no approve/reject buttons', async () => {
    await show(['expenses:read'], {
      'GET /api/v1/expenses': page([expense({ status: 'PENDING_APPROVAL' })]),
    });
    await screen.findByText('EXP-000001');
    expect(screen.queryByRole('region', { name: /needs your decision/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /approve|reject/i })).toBeNull();
  });

  it('TEST-MWP-CASH-007: reverse action is not shown without ledger:reverse', async () => {
    await show(['expenses:read'], {
      'GET /api/v1/expenses': page([expense({ status: 'APPROVED' })]),
    });
    await userEvent.click(await screen.findByRole('button', { name: /EXP-000001/i }));
    const drawer = await screen.findByRole('dialog', { name: /EXP-000001/i });
    expect(within(drawer).queryByRole('button', { name: /reverse/i })).toBeNull();
  });

  it('TEST-MWP-CASH-008: offline disables submit and draft survives a reload', async () => {
    setOnline(false);
    const first = await show(['expenses:read', 'expenses:create'], {
      'GET /api/v1/expenses': page([]),
    });
    await userEvent.click(screen.getByRole('button', { name: /record cash/i }));
    const dialog = await screen.findByRole('dialog', { name: /record cash/i });
    fireEvent.change(within(dialog).getByLabelText(/amount/i), { target: { value: '1250' } });
    fireEvent.change(within(dialog).getByLabelText(/reason/i), { target: { value: 'Generator' } });
    expect(within(dialog).getByRole('button', { name: /record expense/i })).toHaveProperty(
      'disabled',
      true
    );
    first.unmount();

    await show(['expenses:read', 'expenses:create'], { 'GET /api/v1/expenses': page([]) });
    await userEvent.click(screen.getByRole('button', { name: /record cash/i }));
    const reloaded = await screen.findByRole('dialog', { name: /record cash/i });
    expect((within(reloaded).getByLabelText(/amount/i) as HTMLInputElement).value).toBe('1250');
    expect((within(reloaded).getByLabelText(/reason/i) as HTMLInputElement).value).toBe(
      'Generator'
    );
  });
});
