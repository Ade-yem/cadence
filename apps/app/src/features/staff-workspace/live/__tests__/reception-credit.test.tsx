// @vitest-environment jsdom
/**
 * @file Integration tests for Reception credit: customer accounts, credit activity and repayment.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';
import { RECEPTIONIST, customer } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const ledger = (balance: string, data: object[] = []) => ({
  balance,
  aging: { days0to7: balance, days8to14: '0.0000', days15to30: '0.0000', over30: '0.0000' },
  data,
  page: { limit: 50, nextCursor: null },
});
const entry = (patch: object = {}) => ({
  id: 'l1',
  entryType: 'DEBT_CHARGE',
  amount: '3000.0000',
  currency: 'NGN',
  orderId: 'o1',
  paymentId: null,
  runningBalance: '3000.0000',
  createdAt: '2026-12-20T10:00:00.000Z',
  ...patch,
});
const maple = customer({
  id: 'maple',
  displayName: 'Maple Kitchen',
  phone: '0800 555 0156',
  creditCeiling: null,
});
const routes = {
  'GET /api/v1/customers': page([customer(), maple]),
  'GET /api/v1/customers/ade/ledger': ledger('3000.0000', [
    entry(),
    entry({
      id: 'l2',
      entryType: 'REPAYMENT',
      amount: '-500.0000',
      orderId: null,
      runningBalance: '2500.0000',
      createdAt: '2026-12-21T10:00:00.000Z',
    }),
  ]),
  'GET /api/v1/customers/maple/ledger': ledger('0.0000'),
};

describe('Reception credit list', () => {
  const list = async (extra: Record<string, unknown> = {}, permissions = RECEPTIONIST) => {
    const view = open({
      type: 'RECEPTION',
      path: '/credits',
      permissions,
      routes: { ...routes, ...extra },
    });
    await screen.findByRole('heading', { name: 'Credit' });
    return view;
  };

  it('lists each customer with phone, what they owe and their limit', async () => {
    await list();
    const row = (await screen.findByRole('link', { name: 'Ade Stores' })).closest('tr')!;
    await waitFor(() => expect(within(row).getByText('₦3,000.00')).toBeTruthy());
    expect(within(row).getByText('0800 555 0142')).toBeTruthy();
    expect(within(row).getByText('₦50,000.00')).toBeTruthy();
    const noLimit = screen.getByRole('link', { name: 'Maple Kitchen' }).closest('tr')!;
    expect(within(noLimit).getByText('—', { selector: 'td.muted' })).toBeTruthy();
  });

  it('links each row to the account', async () => {
    await list();
    expect(
      (await screen.findByRole('link', { name: 'Open Ade Stores' })).getAttribute('href')
    ).toBe('/workspace/dep-1/credits/ade');
  });

  it('searches by name or phone', async () => {
    await list();
    await screen.findByRole('link', { name: 'Maple Kitchen' });
    await userEvent.type(screen.getByLabelText('Search customers'), '0156');
    expect(screen.queryByRole('link', { name: 'Ade Stores' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Maple Kitchen' })).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Search customers'));
    await userEvent.type(screen.getByLabelText('Search customers'), 'nobody');
    expect(screen.getByText('No customers found.')).toBeTruthy();
  });

  it('shows credit activity across the accounts, newest first', async () => {
    await list();
    const section = screen.getByRole('heading', { name: 'Credit activity' }).closest('section')!;
    await waitFor(() => expect(within(section).getAllByRole('row').length).toBe(3));
    const rows = within(section).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('Repayment')).toBeTruthy();
    expect(within(rows[1]!).getByText('Credit sale')).toBeTruthy();
  });

  it('shows a dash instead of a balance when an account cannot be read', async () => {
    await list({
      'GET /api/v1/customers/ade/ledger': () => {
        throw new ApiError(500, 'INTERNAL', 'Down');
      },
    });
    const row = (await screen.findByRole('link', { name: 'Ade Stores' })).closest('tr')!;
    await waitFor(() => expect(within(row).getAllByText('—').length).toBeGreaterThan(0));
  });
});

describe('Reception customer account', () => {
  const account = async (extra: Record<string, unknown> = {}, permissions = RECEPTIONIST) => {
    const view = open({
      type: 'RECEPTION',
      path: '/credits/ade',
      permissions,
      routes: {
        ...routes,
        'POST /api/v1/customers/ade/repayments': {
          paymentId: 'p1',
          customerId: 'ade',
          amount: '1000.0000',
          tenderType: 'CASH',
          balance: '2000.0000',
        },
        ...extra,
      },
    });
    await screen.findByRole('heading', { name: 'Ade Stores' });
    return view;
  };

  it('shows the balance, limit, phone and ageing', async () => {
    await account();
    expect(await screen.findByText('Outstanding balance')).toBeTruthy();
    const facts = screen.getByRole('heading', { name: 'Account balance' }).closest('section')!;
    expect(within(facts).getByText('Credit limit').nextSibling!.textContent).toBe('₦50,000.00');
    expect(within(facts).getByText('Contact phone').nextSibling!.textContent).toBe('0800 555 0142');
    expect(within(facts).getByText('0–7 days').nextSibling!.textContent).toBe('₦3,000.00');
  });

  it('shows the ledger with signed amounts, running balance and a link to the order', async () => {
    await account();
    const sale = (await screen.findByRole('link', { name: 'Credit sale' })).closest('tr')!;
    expect(within(sale).getByText('+₦3,000.00')).toBeTruthy();
    expect(within(sale).getByText('₦3,000.00', { selector: 'td:last-child' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Credit sale' }).getAttribute('href')).toBe(
      '/workspace/dep-1/records/o1?from=credit&customer=ade'
    );
    expect(screen.getByText('−₦500.00')).toBeTruthy();
  });

  it('records a cash repayment and shows the new balance', async () => {
    const { posts } = await account();
    await userEvent.click(await screen.findByRole('button', { name: /record repayment/i }));
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: '1000' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save repayment' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      amount: '1000',
      tenderType: 'CASH',
    });
    expect(await screen.findByText(/ade stores now owes ₦2,000\.00/i)).toBeTruthy();
  });

  it('records a bank transfer repayment with its reference', async () => {
    const { posts } = await account();
    await userEvent.click(await screen.findByRole('button', { name: /record repayment/i }));
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/received as/i), { target: { value: 'TRANSFER' } });
    fireEvent.change(screen.getByLabelText(/transfer reference/i), { target: { value: 'TRF-77' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save repayment' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      amount: '500',
      tenderType: 'TRANSFER',
      bankReference: 'TRF-77',
    });
  });

  it.each([
    ['zero', '0', 'CASH', '', /above zero/i],
    ['a malformed amount', 'abc', 'CASH', '', /above zero/i],
    ['more than is owed', '3000.01', 'CASH', '', /more than the customer owes/i],
    ['a transfer without a reference', '100', 'TRANSFER', '', /transfer reference/i],
  ])('blocks %s', async (_name, amount, tender, reference, message) => {
    const { posts } = await account();
    await userEvent.click(await screen.findByRole('button', { name: /record repayment/i }));
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: amount } });
    fireEvent.change(screen.getByLabelText(/received as/i), { target: { value: tender } });
    if (reference)
      fireEvent.change(screen.getByLabelText(/transfer reference/i), {
        target: { value: reference },
      });
    await userEvent.click(screen.getByRole('button', { name: 'Save repayment' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(posts()).toHaveLength(0);
  });

  it('can go back to the balance without recording', async () => {
    await account();
    await userEvent.click(await screen.findByRole('button', { name: /record repayment/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to balance' }));
    expect(screen.getByText('Outstanding balance')).toBeTruthy();
  });

  it('offers no repayment without permission or when nothing is owed', async () => {
    await account(
      {},
      RECEPTIONIST.filter((p) => p !== 'repayments:create')
    );
    await screen.findByText('Outstanding balance');
    expect(screen.queryByRole('button', { name: /record repayment/i })).toBeNull();
    cleanup();
    await account({ 'GET /api/v1/customers/ade/ledger': ledger('0.0000') });
    await screen.findByText('Outstanding balance');
    expect(screen.queryByRole('button', { name: /record repayment/i })).toBeNull();
  });

  it('keeps the form open and shows the server refusal', async () => {
    await account({
      'POST /api/v1/customers/ade/repayments': () => {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Repayment refused.');
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /record repayment/i }));
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: '100' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save repayment' }));
    expect(await screen.findByText('Repayment refused.')).toBeTruthy();
    expect(screen.getByLabelText(/amount received/i)).toBeTruthy();
  });

  it('says so when the customer is not available to this department', async () => {
    open({ type: 'RECEPTION', path: '/credits/ghost', permissions: RECEPTIONIST, routes });
    expect(await screen.findByText(/not available to your department/i)).toBeTruthy();
  });

  it('shows the error when the ledger cannot be loaded', async () => {
    open({
      type: 'RECEPTION',
      path: '/credits/ade',
      permissions: RECEPTIONIST,
      routes: {
        ...routes,
        'GET /api/v1/customers/ade/ledger': () => {
          throw new ApiError(500, 'INTERNAL', 'Ledger down.');
        },
      },
    });
    expect(await screen.findByText('Ledger down.')).toBeTruthy();
  });
});
