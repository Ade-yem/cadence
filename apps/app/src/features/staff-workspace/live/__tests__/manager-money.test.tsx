// @vitest-environment jsdom
/** @file Finances: the day's money, recording in and out, deciding on spending, taking back. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { dayKey, dayRange, shiftDay } from '../common';
import { open, page, savedToast, setOnline, type Call } from './harness';
import { MANAGER, expense, finances, income, managerRoutes, movement } from './manager-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const view = async (
  rows: object[] = [],
  routes: Record<string, unknown> = {},
  { permissions = MANAGER, path = '/finances' } = {}
) => {
  const result = open({
    type: 'STORE',
    path,
    permissions,
    routes: managerRoutes({ 'GET /api/v1/finances/movements': page(rows), ...routes }),
  });
  await screen.findByRole('heading', { name: 'Finances' });
  return result;
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const openRow = async (name: string | RegExp) => {
  await userEvent.click(await screen.findByRole('button', { name }));
  return within(await screen.findByRole('dialog'));
};
const without = (...taken: string[]) => MANAGER.filter((p) => !taken.includes(p));
const PENDING = movement({ status: 'PENDING_APPROVAL', version: 4, reversible: false });

describe('the day', () => {
  it('shows the server’s totals and where the cash went', async () => {
    await view([], {
      'GET /api/v1/finances/summary': finances({
        cashTrail: {
          openingFloat: '10000.0000',
          cashTaken: '30000.0000',
          paidOut: '4500.0000',
          givenToSomeone: '20000.0000',
          left: '15500.0000',
        },
      }),
    });
    expect((await screen.findByText('Net today')).closest('div')!.textContent).toContain(
      '₦211,500.00'
    );
    expect(screen.getByText('In the drawer now').closest('div')!.textContent).toContain(
      '₦15,500.00'
    );
  });

  it('asks for the day before when stepping back, never a day to come', async () => {
    const { calls } = await view();
    const today = dayKey(new Date());
    const next = screen.getByRole('button', { name: 'Next day' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    await press('Previous day');
    const { from, to } = dayRange(shiftDay(today, -1));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.url.pathname.endsWith('/finances/movements') &&
            c.url.searchParams.get('from') === from &&
            c.url.searchParams.get('to') === to
        )
      ).toBe(true)
    );
    expect(await screen.findByText('Net for the day')).toBeTruthy();
  });

  it('filters on the server', async () => {
    const { calls } = await view([movement()]);
    type('Type', 'OUT');
    type('Method', 'CASH');
    await waitFor(() => {
      const last = calls.filter((c) => c.url.pathname.endsWith('/movements')).at(-1)!;
      expect(last.url.searchParams.get('direction')).toBe('OUT');
      expect(last.url.searchParams.get('method')).toBe('CASH');
    });
  });

  it('offers to try again when the total or the list fails', async () => {
    let fail = true;
    const broken = (value: unknown) => () => {
      if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
      return value;
    };
    await view([], {
      'GET /api/v1/finances/summary': broken(finances()),
      'GET /api/v1/finances/movements': broken(page([movement()])),
    });
    expect(await screen.findAllByText('Service down')).toHaveLength(2);
    fail = false;
    for (const button of screen.getAllByRole('button', { name: 'Try again' }))
      await userEvent.click(button);
    expect(await screen.findByText('Net today')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Diesel for the van' })).toBeTruthy();
  });

  it('is refused without expenses:read and asks for nothing', async () => {
    const { calls } = open({
      type: 'STORE',
      path: '/finances',
      permissions: without('expenses:read'),
      routes: managerRoutes(),
    });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(calls.some((c) => /finances|expenses/.test(c.path))).toBe(false);
  });
});

describe('recording money out', () => {
  const fill = (amount: string) => {
    type('Amount', amount);
    type('Category', 'FUEL');
    type('Reason', 'Diesel for the van');
  };

  it('sends it and says when it waits for approval', async () => {
    const { posts } = await view([], { 'POST /api/v1/expenses': expense() });
    await press('Record money out');
    expect(
      await screen.findByText('Over ₦5,000.00 needs approval from someone else.')
    ).toBeTruthy();
    fill('4500.50');
    await userEvent.click(screen.getByLabelText('Bank transfer'));
    type(/Paid to/, 'Total Station');
    await press('Save money out');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      category: 'FUEL',
      method: 'TRANSFER',
      amount: '4500.50',
      reason: 'Diesel for the van',
      payee: 'Total Station',
    });
    expect(posts()[0]!.options.idempotencyKey).toBeTruthy();
    expect((await savedToast()).textContent).toContain('waiting for approval');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it.each(['0', '-1', '1.00001', 'abc', '', '1,000'])('refuses "%s"', async (amount) => {
    const { posts } = await view();
    await press('Record money out');
    fill(amount);
    await press('Save money out');
    expect(screen.getByLabelText('Amount').getAttribute('aria-invalid')).toBe('true');
    expect(posts()).toHaveLength(0);
  });

  it('puts too little cash in the drawer beside the amount, and keeps the form', async () => {
    await view([], {
      'POST /api/v1/expenses': () => {
        throw new ApiError(409, 'DRAWER_INSUFFICIENT', 'Only ₦2,000.00 is in the drawer.');
      },
    });
    await press('Record money out');
    fill('4500');
    await press('Save money out');
    expect(await screen.findByText('Only ₦2,000.00 is in the drawer.')).toBeTruthy();
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('4500');
  });

  it('retries with the same key, and cannot be sent offline', async () => {
    let fail = true;
    const { posts } = await view([], {
      'POST /api/v1/expenses': () => {
        if (fail) throw new ApiError(0, 'CONNECTION_FAILED', 'Not confirmed.', true);
        return expense({ status: 'APPROVED' });
      },
    });
    await press('Record money out');
    fill('4500');
    await press('Save money out');
    expect(await screen.findByText('Not confirmed.')).toBeTruthy();
    const save = () => screen.getByRole('button', { name: 'Save money out' }) as HTMLButtonElement;
    setOnline(false);
    await waitFor(() => expect(save().disabled).toBe(true));
    setOnline(true);
    await waitFor(() => expect(save().disabled).toBe(false));
    fail = false;
    await press('Save money out');
    expect((await savedToast()).textContent).toContain('₦4,500.00 out, recorded');
    expect(posts()[1]!.options.idempotencyKey).toBe(posts()[0]!.options.idempotencyKey);
  });

  it('is offered only to those who may record it', async () => {
    await view([], {}, { permissions: without('expenses:create', 'expenses:approve') });
    expect(screen.queryByRole('button', { name: /^Record money/ })).toBeNull();
  });
});

it('records money in that is not an order', async () => {
  const { posts } = await view([], { 'POST /api/v1/finances/income': income() });
  await press('Record money in');
  await press('Save money in');
  expect(screen.getByText('Choose where it came from')).toBeTruthy();
  type('Amount', '6000');
  type('Where it came from', 'SCRAP_SALES');
  type('Reason', '40 empty flour sacks');
  await press('Save money in');
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0]!.options.body).toEqual({
    departmentId: 'dep-1',
    category: 'SCRAP_SALES',
    method: 'CASH',
    amount: '6000',
    reason: '40 empty flour sacks',
  });
  expect((await savedToast()).textContent).toContain('₦6,000.00 in, recorded');
});

describe('deciding on spending', () => {
  it('approves the version that was read', async () => {
    const { posts } = await view([PENDING], {
      'POST /api/v1/expenses/e1/approve': expense({ status: 'APPROVED' }),
    });
    await openRow('Diesel for the van');
    await userEvent.click(await screen.findByRole('button', { name: 'Approve ₦4,500.00' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ expectedVersion: 4 });
    expect((await savedToast()).textContent).toContain('₦4,500.00 approved');
  });

  it('says so when someone else decided first, and does not send it again by itself', async () => {
    const { posts } = await view([PENDING], {
      'POST /api/v1/expenses/e1/approve': () => {
        throw new ApiError(409, 'STALE_VERSION', 'Someone else changed this. Open it again.');
      },
    });
    await openRow('Diesel for the van');
    await userEvent.click(await screen.findByRole('button', { name: /^Approve/ }));
    expect(await screen.findByText('Someone else changed this. Open it again.')).toBeTruthy();
    expect(posts()).toHaveLength(1);
  });

  it('rejects only with a reason', async () => {
    const { posts } = await view([PENDING], {
      'POST /api/v1/expenses/e1/reject': expense({ status: 'REJECTED' }),
    });
    await openRow('Diesel for the van');
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    await press('Reject');
    expect(screen.getByText('Say why')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Reason', 'Get a quote first');
    await press('Reject');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ expectedVersion: 4, note: 'Get a quote first' });
  });

  it('never lets someone approve their own', async () => {
    await view([{ ...PENDING, recordedByMembershipId: 'm1', recordedByName: 'Sam Staff' }]);
    const dialog = await openRow('Diesel for the van');
    expect(await dialog.findByText(/You recorded this, so someone else/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: /^Approve|^Reject/ })).toBeNull();
  });

  it('offers no decision without the right to, or once decided', async () => {
    await view([PENDING], {}, { permissions: without('expenses:approve') });
    let dialog = await openRow('Diesel for the van');
    await dialog.findByText('Asked by');
    expect(dialog.queryByRole('button', { name: /^Approve/ })).toBeNull();
    cleanup();
    await view([movement()]);
    dialog = await openRow('Diesel for the van');
    expect(dialog.queryByRole('button', { name: /^Approve/ })).toBeNull();
  });
});

describe('taking a record back', () => {
  it.each([
    ['spending', movement(), 'POST /api/v1/expenses/e1/reverse', expense()],
    [
      'income',
      movement({ source: 'INCOME', amount: '6000.0000', category: 'SCRAP_SALES' }),
      'POST /api/v1/finances/income/e1/reverse',
      income(),
    ],
  ])('sends %s to its own ledger, with a reason', async (_, row, route, answer) => {
    const { posts } = await view([row], { [route]: answer });
    await openRow('Diesel for the van');
    await press('Take it back');
    await press('Take it back');
    expect(posts()).toHaveLength(0);
    type('Reason', 'Recorded twice');
    await press('Take it back');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(`POST ${posts()[0]!.url.pathname}`).toBe(route);
    expect(posts()[0]!.options.body).toEqual({ reason: 'Recorded twice' });
  });

  it('names what was taken back, and why', async () => {
    await view([
      movement({
        amount: '4500.0000',
        reversal: true,
        reversible: false,
        reversalReason: 'Recorded twice',
      }),
    ]);
    const dialog = await openRow('Taken back: Diesel for the van');
    expect(dialog.getByText('Recorded twice')).toBeTruthy();
  });

  it('is not offered without ledger:reverse or on what cannot be', async () => {
    await view([movement()], {}, { permissions: without('ledger:reverse') });
    let dialog = await openRow('Diesel for the van');
    expect(dialog.queryByRole('button', { name: 'Take it back' })).toBeNull();
    cleanup();
    // Reception's own records are corrected in Reception.
    await view([movement({ source: 'ORDER', number: 'ORD-000001', reversible: false })]);
    dialog = await openRow('Order ORD-000001');
    expect(dialog.queryByRole('button', { name: 'Take it back' })).toBeNull();
  });
});

describe('cash handed to you', () => {
  const given = expense({
    id: 'ex9',
    kind: 'HANDOVER',
    amount: '40000.0000',
    reason: 'To bank',
    recipientMembershipId: 'm1',
    status: 'APPROVED',
  });
  const mine = (state: { settled: boolean }) => (call: Call) =>
    page(call.url.searchParams.has('awaitingMyReceipt') && !state.settled ? [given] : []);
  const start = async () => {
    const panel = within(await screen.findByRole('region', { name: 'Cash handed to you' }));
    await userEvent.click(panel.getByRole('button', { name: 'Confirm ₦40,000.00 from Adeola' }));
  };

  it('is confirmed only once it has been counted and matches', async () => {
    const state = { settled: false };
    const { posts } = await view([], {
      'GET /api/v1/expenses': mine(state),
      'POST /api/v1/expenses/ex9/confirm-receipt': () => {
        state.settled = true;
        return { ...given, receivedAt: new Date().toISOString() };
      },
    });
    await start();
    await press('Confirm ₦40,000.00');
    expect(screen.getByText('Enter what you counted, without commas')).toBeTruthy();
    type('Amount you counted', '39000');
    expect(screen.getByText(/Adeola recorded ₦40,000\.00/)).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Amount you counted', '40000');
    await press('Confirm ₦40,000.00');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect((await savedToast()).textContent).toContain('You confirmed ₦40,000.00');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Cash handed to you' })).toBeNull()
    );
  });

  it('can be denied', async () => {
    const state = { settled: false };
    await view([], {
      'GET /api/v1/expenses': mine(state),
      'POST /api/v1/expenses/ex9/deny-receipt': () => {
        state.settled = true;
        return { ...given, status: 'REVERSED' };
      },
    });
    await start();
    await press('I didn’t receive this');
    expect((await savedToast()).textContent).toContain('back in Adeola’s drawer');
  });

  it('keeps asking when confirming fails', async () => {
    await view([], {
      'GET /api/v1/expenses': mine({ settled: false }),
      'POST /api/v1/expenses/ex9/confirm-receipt': () => {
        throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'It was reversed.');
      },
    });
    await start();
    type('Amount you counted', '40000');
    await press('Confirm ₦40,000.00');
    expect(await screen.findByText('It was reversed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm ₦40,000.00' })).toBeTruthy();
  });
});
