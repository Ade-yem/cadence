// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception customer directory and customer profile.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { open, page, setOnline } from './harness';
import { RECEPTIONIST, customer, order } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const ledger = {
  balance: '3000.0000',
  aging: { days0to7: '3000.0000', days8to14: '0.0000', days15to30: '0.0000', over30: '0.0000' },
  data: [
    {
      id: 'l1',
      entryType: 'DEBT_CHARGE',
      amount: '3000.0000',
      currency: 'NGN',
      orderId: 'o1',
      paymentId: null,
      runningBalance: '3000.0000',
      createdAt: '2026-12-20T10:00:00.000Z',
    },
  ],
  page: { limit: 50, nextCursor: null },
};
const routes = {
  'GET /api/v1/customers': page([
    customer(),
    customer({ id: 'maple', displayName: 'Maple Kitchen' }),
  ]),
  'GET /api/v1/customers/ade/ledger': ledger,
  'GET /api/v1/customers/maple/ledger': { ...ledger, balance: '0.0000', data: [] },
  'GET /api/v1/orders': page([
    order({ id: 'o1', number: 'ORD-0001', customerId: 'ade', customerName: 'Ade Stores' }),
    order({ id: 'o2', number: 'ORD-0002', customerId: null, customerName: null }),
  ]),
};

describe('Reception customers', () => {
  it('lists customers in a table whose rows open the customer', async () => {
    open({ type: 'RECEPTION', path: '/customers', permissions: RECEPTIONIST, routes });
    const table = await screen.findByRole('region', { name: 'Customer directory' });
    expect(await within(table).findByText('Maple Kitchen')).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'Owes' })).toBeTruthy();
    await userEvent.setup().click(within(table).getByRole('link', { name: 'Maple Kitchen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Maple Kitchen' })).toBeTruthy();
  });

  it('filters by name', async () => {
    open({ type: 'RECEPTION', path: '/customers', permissions: RECEPTIONIST, routes });
    const search = await screen.findByRole('textbox', { name: 'Search customers' });
    await userEvent.setup().type(search, 'maple');
    const table = screen.getByRole('region', { name: 'Customer directory' });
    expect(within(table).queryByRole('link', { name: 'Ade Stores' })).toBeNull();
    expect(within(table).getByRole('link', { name: 'Maple Kitchen' })).toBeTruthy();
  });

  it('shows the profile with order history, credit history and credit standing', async () => {
    open({ type: 'RECEPTION', path: '/customers/ade', permissions: RECEPTIONIST, routes });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ade Stores' })).toBeTruthy();
    const orders = await screen.findByRole('region', { name: 'Order history' });
    expect(await within(orders).findByText('ORD-0001')).toBeTruthy();
    expect(within(orders).queryByText('ORD-0002')).toBeNull();
    const credit = screen.getByRole('region', { name: 'Credit history' });
    expect(await within(credit).findByText('Credit sale')).toBeTruthy();
    const standing = screen.getByRole('region', { name: 'Credit standing' });
    expect(await within(standing).findByText(/3,000\.00/)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Customer details' })).toBeTruthy();
  });

  it('says so when the customer is unknown', async () => {
    open({ type: 'RECEPTION', path: '/customers/nobody', permissions: RECEPTIONIST, routes });
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
