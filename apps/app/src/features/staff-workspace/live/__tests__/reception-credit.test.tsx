// @vitest-environment jsdom
/** @file Integration tests for Reception credit: who owes, and recording a repayment. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline } from './harness';
import {
  RECEPTIONIST,
  creditAccount,
  creditAccounts,
  customer,
  ledger,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const maple = creditAccount({
  customerId: 'maple',
  displayName: 'Maple Kitchen',
  balance: '500.0000',
  oldestUnpaid: { orderId: 'o2', orderNumber: 'ORD-000002', createdAt: daysAgo(9) },
});
const routes = {
  'GET /api/v1/customers': page([
    customer(),
    customer({ id: 'maple', displayName: 'Maple Kitchen' }),
  ]),
  'GET /api/v1/customers/ade/ledger': ledger('3000.0000'),
  'GET /api/v1/credit/accounts': {
    ...creditAccounts([creditAccount(), maple], '3500.0000'),
    aging: { days0to7: '3000.0000', days8to14: '500.0000', days15to30: '0.0000', over30: '0.0000' },
  },
};
const without = (...permissions: string[]) => RECEPTIONIST.filter((p) => !permissions.includes(p));

describe('Reception credit list', () => {
  const list = async (extra: Record<string, unknown> = {}, permissions = RECEPTIONIST) => {
    open({ type: 'RECEPTION', path: '/credits', permissions, routes: { ...routes, ...extra } });
    await screen.findByRole('heading', { name: 'Credit' });
  };

  it('lists who owes, how much and since when, linking to the customer', async () => {
    await list();
    const link = await screen.findByRole('link', { name: 'Ade Stores' });
    expect(link.getAttribute('href')).toBe('/workspace/dep-1/customers/ade');
    expect(link.closest('tr')!.textContent).toBe('Ade StoresORD-000001, today₦50,000.00₦3,000.00');
    expect(screen.getByRole('row', { name: /Maple Kitchen/ }).textContent).toContain(
      'ORD-000002, 9 days'
    );
    expect(screen.getByText('2 customers owe')).toBeTruthy();
  });

  it('adds the ages up to the total owed', async () => {
    await list();
    const part = async (label: string) =>
      (await screen.findByText(label, { selector: 'dt, dt *' })).closest('div')!.textContent;
    expect(await part('Up to 7 days')).toContain('₦3,000.00');
    expect(await part('8 to 14 days')).toContain('₦500.00');
    expect(await part('Total owed')).toContain('₦3,500.00');
  });

  it('leaves out someone whose sent order is unpaid but not yet a debt', async () => {
    await list({
      'GET /api/v1/credit/accounts': creditAccounts(
        [creditAccount({ balance: '0.0000', unpaidSentOrders: '900.0000' })],
        '0.0000'
      ),
    });
    expect(await screen.findByText('Nobody owes anything')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Record repayment' })).toBeNull();
  });

  it('finds a customer by name', async () => {
    await list();
    await screen.findByRole('link', { name: 'Ade Stores' });
    const search = screen.getByLabelText('Customer name');
    await userEvent.type(search, 'maple');
    expect(screen.queryByRole('link', { name: 'Ade Stores' })).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    await userEvent.click(screen.getByRole('button', { name: 'Show everyone' }));
    expect(screen.getByRole('link', { name: 'Ade Stores' })).toBeTruthy();
  });

  it('offers a repayment only with permission', async () => {
    await list({}, without('repayments:create'));
    await screen.findByRole('link', { name: 'Ade Stores' });
    expect(screen.queryByRole('link', { name: 'Record repayment' })).toBeNull();
  });

  it('reports a failure and tries again', async () => {
    let fail = true;
    await list({
      'GET /api/v1/credit/accounts': () => {
        if (fail) throw new ApiError(500, 'INTERNAL', 'Credit is down.');
        return creditAccounts([creditAccount()]);
      },
    });
    expect(await screen.findByText('Credit is down.')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Ade Stores' })).toBeTruthy();
  });

  it('sends the old account address to the customer', async () => {
    open({ type: 'RECEPTION', path: '/credits/ade', permissions: RECEPTIONIST, routes });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ade Stores' })).toBeTruthy();
  });
});

describe('Reception repayment', () => {
  const repay = async (extra: Record<string, unknown> = {}, query = '?customer=ade') => {
    const view = open({
      type: 'RECEPTION',
      path: `/credits/repayment${query}`,
      permissions: RECEPTIONIST,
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
    await screen.findByRole('heading', { name: 'Record repayment' });
    await screen.findByRole('option', { name: 'Ade Stores' });
    return view;
  };
  const set = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save repayment' }));

  it('records cash and shows what they will owe', async () => {
    const { posts } = await repay();
    expect(screen.getByLabelText<HTMLSelectElement>('Customer').value).toBe('ade');
    set('Amount received', '1000');
    const balance = within(screen.getByRole('region', { name: 'Balance' }));
    expect(balance.getByText('Owes now').nextSibling!.textContent).toBe('₦3,000.00');
    expect(balance.getByText('Will owe').nextSibling!.textContent).toBe('₦2,000.00');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      amount: '1000',
      tenderType: 'CASH',
    });
    expect((await savedToast()).textContent).toContain('Repayment of ₦1,000.00 saved');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ade Stores' })).toBeTruthy();
  });

  it('records a bank transfer with its reference', async () => {
    const { posts } = await repay();
    set('Amount received', '500');
    await userEvent.click(screen.getByLabelText('Bank transfer'));
    await save();
    expect(screen.getByText('Enter the reference from the bank alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    set('Transfer reference', 'TRF-77');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      amount: '500',
      tenderType: 'TRANSFER',
      bankReference: 'TRF-77',
    });
  });

  it.each([
    ['0', 'Enter an amount above zero, without commas'],
    ['abc', 'Enter an amount above zero, without commas'],
    ['3000.01', 'This is more than the ₦3,000.00 they owe'],
  ])('refuses an amount of %s', async (amount, message) => {
    const { posts } = await repay();
    set('Amount received', amount);
    await save();
    expect(screen.getByText(message)).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('asks who is paying when no customer was chosen', async () => {
    const { posts } = await repay({}, '');
    set('Amount received', '100');
    await save();
    expect(screen.getByText('Choose who is paying', { selector: 'p' })).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('keeps the form and shows the server refusal', async () => {
    await repay({
      'POST /api/v1/customers/ade/repayments': () => {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Repayment refused.');
      },
    });
    set('Amount received', '100');
    await save();
    expect(await screen.findByText('Repayment refused.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Amount received').value).toBe('100');
  });
});
