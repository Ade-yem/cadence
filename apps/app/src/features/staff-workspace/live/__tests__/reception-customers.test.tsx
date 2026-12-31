// @vitest-environment jsdom
/** @file Integration tests for the Reception customer directory and one customer's page. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline, type Call } from './harness';
import {
  RECEPTIONIST,
  creditAccount,
  creditAccounts,
  customer,
  ledger,
  ledgerEntry,
  order,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const people = [
  customer(),
  customer({ id: 'maple', displayName: 'Maple Kitchen', creditCeiling: '0.0000', phone: null }),
];
const routes = {
  'GET /api/v1/customers': ({ url }: Call) =>
    page(
      people.filter((c) =>
        c.displayName.toLowerCase().includes(url.searchParams.get('search') ?? '')
      )
    ),
  'GET /api/v1/credit/accounts': creditAccounts([
    creditAccount({ balance: '3000.0000', unpaidSentOrders: '1000.0000' }),
  ]),
  'GET /api/v1/customers/ade/ledger': ledger('2500.0000', [
    ledgerEntry({
      id: 'l3',
      entryType: 'REPAYMENT',
      amount: '-500.0000',
      orderId: null,
      orderNumber: null,
      tenderType: 'CASH',
      runningBalance: '2500.0000',
    }),
    ledgerEntry(),
  ]),
  'GET /api/v1/orders': page([order({ customerId: 'ade', customerName: 'Ade Stores' })]),
};
const without = (...permissions: string[]) => RECEPTIONIST.filter((p) => !permissions.includes(p));
const show = (path: string, extra: Record<string, unknown> = {}, permissions = RECEPTIONIST) =>
  open({ type: 'RECEPTION', path, permissions, routes: { ...routes, ...extra } });

describe('Reception customers', () => {
  it('lists each customer with their limit, what they can still use and what they owe', async () => {
    show('/customers');
    const table = await screen.findByRole('table', { name: 'Customers' });
    const link = await within(table).findByRole('link', { name: 'Ade Stores' });
    await waitFor(() =>
      expect(link.closest('tr')!.textContent).toBe(
        'Ade Stores0800 555 0142₦50,000.00₦46,000.00₦3,000.00'
      )
    );
    expect(within(table).getByRole('row', { name: /Maple Kitchen/ }).textContent).toBe(
      'Maple Kitchen–No credit–₦0.00'
    );
    expect(link.getAttribute('href')).toBe('/workspace/dep-1/customers/ade');
  });

  it('searches on the server', async () => {
    show('/customers');
    await screen.findByRole('link', { name: 'Ade Stores' });
    await userEvent.type(screen.getByLabelText('Name or phone'), 'maple');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Ade Stores' })).toBeNull());
    expect(screen.getByRole('link', { name: 'Maple Kitchen' })).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Name or phone'), 'zzz');
    expect(await screen.findByText('No customers match “maplezzz”')).toBeTruthy();
  });

  it('adds a customer, checking the phone and email', async () => {
    const { posts } = show('/customers', {
      'POST /api/v1/customers': customer({ id: 'ade' }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Add customer' }));
    const drawer = within(await screen.findByRole('dialog', { name: 'Add customer' }));
    const save = () => userEvent.click(drawer.getByRole('button', { name: 'Add customer' }));
    await userEvent.type(drawer.getByLabelText(/phone/i), '12');
    await userEvent.type(drawer.getByLabelText(/email/i), 'ade@');
    await save();
    for (const message of [
      'Enter the customer’s name',
      'Enter a full phone number',
      'Enter a full email address',
    ])
      expect(drawer.getByText(message)).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await userEvent.type(drawer.getByLabelText('Name'), ' Ade Stores ');
    await userEvent.type(drawer.getByLabelText(/phone/i), '34567890');
    await userEvent.clear(drawer.getByLabelText(/email/i));
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ displayName: 'Ade Stores', phone: '1234567890' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ade Stores' })).toBeTruthy();
  });

  it('hides credit and adding from someone without those permissions', async () => {
    show('/customers', {}, without('customers:ledger:read', 'customers:manage'));
    await screen.findByRole('link', { name: 'Ade Stores' });
    expect(screen.queryByRole('columnheader', { name: 'Owes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add customer' })).toBeNull();
  });

  it('keeps the list when only the credit figures fail', async () => {
    show('/customers', {
      'GET /api/v1/credit/accounts': () => {
        throw new ApiError(500, 'INTERNAL', 'Down');
      },
    });
    expect(await screen.findByText('Couldn’t load what customers owe')).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Ade Stores' })).toBeTruthy();
  });
});

describe('Reception customer page', () => {
  it('shows where their credit stands, its history and their orders', async () => {
    const { calls } = show('/customers/ade');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ade Stores' })).toBeTruthy();
    const left = await screen.findByText('Can still use', { selector: 'dt, dt *' });
    expect(left.closest('div')!.textContent).toContain('₦47,500.00');
    const credit = within(screen.getByRole('table', { name: 'Credit history' }));
    expect(credit.getByRole('row', { name: /ORD-000001/ }).textContent).toContain('₦3,000.00');
    expect(credit.getByRole('row', { name: /Repayment, cash/ }).textContent).toContain(
      '₦500.00₦2,500.00'
    );
    const orders = within(screen.getByRole('table', { name: 'Orders' }));
    // Only the number: the page is already about this customer.
    expect(await orders.findByRole('link', { name: 'ORD-000001' })).toBeTruthy();
    expect(
      calls.find((c) => c.url.pathname === '/api/v1/orders')!.url.searchParams.get('customerId')
    ).toBe('ade');
    expect(screen.getByRole('link', { name: 'Record repayment' }).getAttribute('href')).toBe(
      '/workspace/dep-1/credits/repayment?customer=ade'
    );
    expect(screen.getByRole('link', { name: 'New order' }).getAttribute('href')).toBe(
      '/workspace/dep-1/orders/new?customer=ade'
    );
  });

  it('loads older credit entries', async () => {
    show('/customers/ade', {
      'GET /api/v1/customers/ade/ledger': ({ url }: Call) =>
        url.searchParams.get('cursor')
          ? ledger('3000.0000', [ledgerEntry({ id: 'old', orderNumber: 'ORD-000000' })])
          : ledger('3000.0000', [ledgerEntry()], 'next'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Show older entries' }));
    expect(await screen.findByText('ORD-000000')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show older entries' })).toBeNull();
  });

  it('offers no repayment when nothing is owed or without permission', async () => {
    show('/customers/ade', { 'GET /api/v1/customers/ade/ledger': ledger('0.0000') });
    await screen.findByText('No credit used');
    expect(screen.queryByRole('link', { name: 'Record repayment' })).toBeNull();
    cleanup();
    show('/customers/ade', {}, without('repayments:create'));
    await screen.findByText('Can still use', { selector: 'dt, dt *' });
    expect(screen.queryByRole('link', { name: 'Record repayment' })).toBeNull();
  });

  it('reports credit history that cannot be loaded', async () => {
    show('/customers/ade', {
      'GET /api/v1/customers/ade/ledger': () => {
        throw new ApiError(500, 'INTERNAL', 'Ledger down.');
      },
    });
    expect(await screen.findByText('Ledger down.')).toBeTruthy();
  });

  it('says so when the customer is unknown', async () => {
    show('/customers/nobody');
    expect(await screen.findByText('Customer not found')).toBeTruthy();
  });
});
