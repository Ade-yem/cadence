// @vitest-environment jsdom
/** @file Stock, catalogue, suppliers, credit limits, incidents and logs as the manager sees them. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline } from './harness';
import {
  MANAGER,
  balance,
  duty,
  incident,
  managerRoutes,
  material,
  supplier,
} from './manager-fixtures';
import { creditAccount, creditAccounts, customer, product } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const view = (path: string, routes: Record<string, unknown> = {}, permissions = MANAGER) =>
  open({ type: 'STORE', path, permissions, routes: managerRoutes(routes) });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const without = (...taken: string[]) => MANAGER.filter((p) => !taken.includes(p));
const patches = (calls: { options: { method?: string } }[]) =>
  calls.filter((c) => c.options.method === 'PATCH') as {
    path: string;
    options: { body: unknown };
  }[];

describe('stock', () => {
  const history = (onHand: string) => ({
    data: [
      {
        id: 'mv1',
        departmentId: 'dep-1',
        itemId: 'flour',
        uom: 'KILOGRAM',
        quantityDelta: onHand,
        balance: onHand,
        movementType: 'PROCUREMENT_RECEIPT',
        sourceType: 'RECEIPT',
        sourceId: 'r1',
        sourceNumber: 'RCV-000001',
        reason: null,
        createdByMembershipId: 'm1',
        createdByName: 'Adeyinka',
        createdAt: '2026-12-21T09:00:00.000Z',
      },
    ],
    page: { limit: 1, nextCursor: null },
  });

  it('shows exact quantities and labels what is low or out', async () => {
    view('/stock', {
      'GET /api/v1/inventory/balances': page([
        balance({ quantity: '0.3000' }),
        balance({ itemId: 'sugar', itemName: 'Sugar', quantity: '0.0000' }),
        balance({ itemId: 'salt', itemName: 'Salt', quantity: '90.0000', low: false }),
      ]),
    });
    const row = async (name: string) =>
      within(await screen.findByRole('row', { name: new RegExp(`^${name}`) }));
    expect((await row('Flour')).getByText('0.3 kg')).toBeTruthy();
    expect((await row('Flour')).getByText('Low')).toBeTruthy();
    expect((await row('Sugar')).getByText('Out')).toBeTruthy();
    expect((await row('Salt')).queryByText(/^(Low|Out)$/)).toBeNull();
  });

  it('asks the server for low materials only', async () => {
    const { calls } = view('/stock?show=low');
    expect(await screen.findByText('Nothing is low')).toBeTruthy();
    const asked = calls.find((c) => c.url.pathname.endsWith('/balances'))!;
    expect(asked.url.searchParams.get('low')).toBe('true');
    expect(asked.url.searchParams.get('itemType')).toBe('RAW_MATERIAL');
  });

  it('sends the difference from the records, with a reason', async () => {
    const { posts } = view('/stock', {
      'GET /api/v1/inventory/history': history('40.0000'),
      'POST /api/v1/inventory/adjustments': {
        id: 'ad1',
        number: 'ADJ-000001',
        departmentId: 'dep-1',
        itemId: 'flour',
        quantity: '-2.5000',
        reason: 'Bag split',
        countId: null,
        createdAt: '2026-12-22T09:00:00.000Z',
      },
    });
    await screen.findByRole('heading', { name: 'Stock' });
    await press('Adjust stock');
    type('Material', 'flour');
    expect(await screen.findByText('40 kg')).toBeTruthy();
    type('Counted on the shelf', '40');
    type('Reason', 'Bag split');
    await press('Save correction');
    expect(screen.getByText('The records already say this')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Counted on the shelf', '37.5');
    await press('Save correction');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      itemId: 'flour',
      quantity: '-2.5000',
      reason: 'Bag split',
    });
    expect((await savedToast()).textContent).toContain('Flour is now 37.5 kg');
  });

  it('offers a retry and no old figures after a failure', async () => {
    let fail = true;
    view('/stock', {
      'GET /api/v1/inventory/balances': () => {
        if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
        return page([balance()]);
      },
    });
    expect(await screen.findByText('Service down')).toBeTruthy();
    expect(screen.queryByText('40 kg')).toBeNull();
    fail = false;
    await press('Try again');
    expect(await screen.findByText('40 kg')).toBeTruthy();
  });

  it('does not offer to adjust without inventory:adjust', async () => {
    view('/stock', {}, without('inventory:adjust'));
    await screen.findByRole('heading', { name: 'Stock' });
    expect(screen.queryByRole('button', { name: 'Adjust stock' })).toBeNull();
  });
});

describe('catalogue', () => {
  it('adds a product with its price and warning level', async () => {
    const { posts } = view('/catalogue', { 'POST /api/v1/items': product() });
    await screen.findByRole('heading', { name: 'Catalogue' });
    await press('Add product');
    const save = async () =>
      userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Add product' })
      );
    await save();
    expect(screen.getByText('Enter the product’s name')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Name', 'Family Loaf');
    type('Code', 'BR-001');
    type('Sold by', 'EACH');
    type(/^Price/, '1,200');
    await save();
    expect(posts()).toHaveLength(0);
    type(/^Price/, '1200');
    type(/^Warn me/, '20');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      name: 'Family Loaf',
      sku: 'BR-001',
      itemType: 'FINISHED_GOOD',
      uom: 'EACH',
      sellingPrice: '1200',
      reorderLevel: '20',
    });
  });

  it('changes a price against the version read, without changing the unit', async () => {
    const loaf = product({ updatedAt: '2026-12-20T08:00:00.000Z' });
    const { calls } = view('/catalogue', {
      'GET /api/v1/items': page([loaf]),
      'PATCH /api/v1/items/loaf': { ...loaf, sellingPrice: '1300.0000' },
    });
    await userEvent.click(await screen.findByRole('button', { name: /^Family Loaf/ }));
    expect(screen.queryByLabelText('Sold by')).toBeNull();
    type(/^Price/, '1300');
    expect(
      screen.getByText(/Was ₦1,200\.00\. Orders already taken keep the old price/)
    ).toBeTruthy();
    await press('Save changes');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.options.body).toMatchObject({
      sellingPrice: '1300',
      expectedUpdatedAt: '2026-12-20T08:00:00.000Z',
    });
  });

  it('puts a code that is taken beside the code', async () => {
    view('/catalogue?view=materials', {
      'GET /api/v1/items': page([material('flour', 'Flour')]),
      'PATCH /api/v1/items/flour': () => {
        throw new ApiError(409, 'CONFLICT', 'Duplicate');
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /^Flour/ }));
    expect(screen.queryByLabelText(/^Price/)).toBeNull();
    await press('Save changes');
    expect(await screen.findByText('Another item already uses this code')).toBeTruthy();
    expect(screen.queryByText('Duplicate')).toBeNull();
  });

  it('is read-only without items:manage', async () => {
    view('/catalogue', { 'GET /api/v1/items': page([product()]) }, without('items:manage'));
    expect(await screen.findByText('Family Loaf')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Family Loaf|^Add/ })).toBeNull();
  });
});

describe('suppliers', () => {
  it('adds one, sending only what was filled in', async () => {
    const { posts } = view('/suppliers', { 'POST /api/v1/suppliers': supplier() });
    await screen.findByRole('heading', { name: 'Suppliers' });
    await press('Add supplier');
    const save = async () =>
      userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Add supplier' })
      );
    type('Name', 'Lagos Mills');
    type(/^Email/, 'nope');
    await save();
    expect(screen.getByText('This email address is not complete')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type(/^Email/, 'sales@mills.test');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      name: 'Lagos Mills',
      contactEmail: 'sales@mills.test',
    });
    expect((await savedToast()).textContent).toContain('Lagos Mills added');
  });

  it('does not say it was saved when the answer names no supplier', async () => {
    const { posts } = view('/suppliers', { 'POST /api/v1/suppliers': {} });
    await screen.findByRole('heading', { name: 'Suppliers' });
    await press('Add supplier');
    type('Name', 'Lagos Mills');
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Add supplier' })
    );
    await waitFor(() => expect(posts()).toHaveLength(1));
    // Saving closes the drawer, so an open one with a problem is what says it was not confirmed.
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Lagos Mills');
  });

  it('edits and archives', async () => {
    const { calls } = view('/suppliers', {
      'PATCH /api/v1/suppliers/mills': supplier({ status: 'INACTIVE' }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Lagos Mills' }));
    type(/^Contact/, '');
    await press('Save changes');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.options.body).toMatchObject({
      name: 'Lagos Mills',
      contactName: null,
      expectedUpdatedAt: '2026-12-20T08:00:00.000Z',
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Lagos Mills' }));
    await press('Archive');
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]!.options.body).toMatchObject({ status: 'INACTIVE' });
  });

  it('is read-only without suppliers:manage', async () => {
    view('/suppliers', {}, without('suppliers:manage'));
    expect(await screen.findByText('Lagos Mills')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lagos Mills|Add supplier/ })).toBeNull();
  });
});

describe('credit limits', () => {
  const routes = {
    'GET /api/v1/customers': page([customer({ updatedAt: '2026-12-20T08:00:00.000Z' })]),
    'GET /api/v1/credit/accounts': creditAccounts([creditAccount()]),
  };
  const drawer = async (extra = {}, permissions = MANAGER) => {
    const result = view('/customers', { ...routes, ...extra }, permissions);
    await userEvent.click(await screen.findByRole('button', { name: 'Ade Stores' }));
    return result;
  };

  it('raises a limit up to the most the owner allows', async () => {
    const { calls } = await drawer({
      'PATCH /api/v1/customers/ade': customer({ creditCeiling: '80000.0000' }),
    });
    await screen.findByText(/Up to ₦100,000\.00/);
    type('New credit limit', '100001');
    expect(screen.getByText(/The most your business allows is ₦100,000\.00/)).toBeTruthy();
    await press('Save limit');
    expect(patches(calls)).toHaveLength(0);
    type('New credit limit', '80000');
    expect(screen.getByText('₦77,000.00')).toBeTruthy();
    await press('Save limit');
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.options.body).toEqual({
      creditCeiling: '80000',
      expectedUpdatedAt: '2026-12-20T08:00:00.000Z',
    });
    expect((await savedToast()).textContent).toContain('Ade Stores can now owe up to ₦80,000.00');
  });

  it('says who has to act when the business gives no credit', async () => {
    await drawer({
      'GET /api/v1/tenants/current/settings': {
        thresholds: { expenseApprovalAmount: '5000.0000' },
        credit: { maxCustomerCreditCeiling: '0.0000' },
      },
    });
    expect(await screen.findByText('Your business does not give credit yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save limit' })).toBeNull();
  });

  it('is read-only without customers:credit:manage', async () => {
    await drawer({}, without('customers:credit:manage'));
    expect(await screen.findByText('Limit now')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save limit' })).toBeNull();
  });
});

describe('incidents', () => {
  it('opens one with both figures, the reason and its batch', async () => {
    view('/incidents', { 'GET /api/v1/incidents': page([incident()]) });
    await userEvent.click(await screen.findByRole('button', { name: 'Family Loaf 2 short' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('150')).toBeTruthy();
    expect(dialog.getByText('148')).toBeTruthy();
    expect(dialog.getByText('Two were crushed')).toBeTruthy();
    expect(dialog.getByRole('link', { name: 'BAT-000001' }).getAttribute('href')).toBe(
      '/workspace/dep-1/batches?batch=b1'
    );
  });

  it('filters by type on the server, starting with the last week', async () => {
    const { calls } = view('/incidents');
    await screen.findByText('No incidents here');
    type('Type', 'TRANSFER_DISCREPANCY');
    await waitFor(() => {
      const last = calls.filter((c) => c.url.pathname.endsWith('/incidents')).at(-1)!;
      expect(last.url.searchParams.get('types')).toBe('TRANSFER_DISCREPANCY');
      expect(last.url.searchParams.get('from')).toBeTruthy();
    });
  });

  it('is refused without incidents:read', async () => {
    const { calls } = view('/incidents', {}, without('incidents:read'));
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(calls.some((c) => c.url.pathname.endsWith('/incidents'))).toBe(false);
  });
});

describe('logs', () => {
  const entry = (patch: object) => ({
    id: 'r1',
    type: 'RECEIPT_POSTED',
    occurredAt: '2026-12-16T10:00:00.000Z',
    title: 'Delivery RCV-000001',
    actorName: 'Adeyinka',
    amount: '10000.0000',
    currency: 'NGN',
    status: 'POSTED',
    departmentName: 'Store',
    target: { kind: 'receipt', id: 'r1' },
    ...patch,
  });

  it('covers every department, and links to the page that says more', async () => {
    const { calls } = view('/history', {
      'GET /api/v1/shifts/on-duty': [
        duty(),
        duty({ departmentId: 'disp', departmentName: 'Dispatch' }),
      ],
      'GET /api/v1/activity': {
        data: [
          entry({}),
          entry({
            id: 'o1',
            type: 'ORDER_SENT',
            title: 'Order ORD-000001',
            departmentName: 'Reception',
            target: { kind: 'order', id: 'o1' },
          }),
        ],
        page: { limit: 50, nextCursor: null },
      },
    });
    const link = await screen.findByRole('link', { name: /RCV-000001/ });
    expect(link.getAttribute('href')).toBe('/workspace/dep-1/deliveries?delivery=r1');
    // Orders have no page here; Reception keeps them.
    expect(screen.getByText('Order ORD-000001')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /ORD-000001/ })).toBeNull();
    await screen.findByRole('option', { name: 'Dispatch' });
    type('Department', 'disp');
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.url.pathname === '/api/v1/activity' &&
            c.url.searchParams.get('departmentId') === 'disp'
        )
      ).toBe(true)
    );
  });
});
