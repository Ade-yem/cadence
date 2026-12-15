// @vitest-environment jsdom
/**
 * @file TEST-OPW-UI-001: Store receipts and petty cash against the live API.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../api/http';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const items = page([
  {
    id: 'flour',
    tenantId: 'ten-1',
    itemType: 'RAW_MATERIAL',
    name: 'Flour',
    sku: 'F',
    uom: 'KILOGRAM',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: null,
  },
  {
    id: 'egg',
    tenantId: 'ten-1',
    itemType: 'RAW_MATERIAL',
    name: 'Eggs',
    sku: 'E',
    uom: 'EACH',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: null,
  },
]);
const suppliers = page([{ id: 'sup', tenantId: 'ten-1', name: 'Mill Supplies', status: 'ACTIVE' }]);
const receipt = (patch: object = {}) => ({
  id: 'rc1',
  number: 'RCV-000007',
  branchId: 'br-1',
  departmentId: 'dep-1',
  supplierId: 'sup',
  supplierReference: 'INV-1',
  receivedOn: '2026-12-10',
  status: 'POSTED',
  totalAmount: '42525.0000',
  currency: 'NGN',
  notes: null,
  reversesReceiptId: null,
  reversalReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-10T10:00:00.000Z',
  lines: [
    {
      id: 'l1',
      itemId: 'flour',
      quantity: '50.0000',
      unitCost: '850.5000',
      lineTotal: '42525.0000',
    },
  ],
  ...patch,
});
const STORE = ['items:read', 'suppliers:read', 'procurement:read', 'procurement:create'];
const base = { 'GET /api/v1/items': items, 'GET /api/v1/suppliers': suppliers };

async function form(routes: Record<string, unknown> = {}) {
  const view = open({
    type: 'STORE',
    path: '/receipts/new',
    permissions: STORE,
    routes: { ...base, 'POST /api/v1/procurement/receipts': receipt(), ...routes },
  });
  await screen.findByRole('heading', { name: /record a delivery/i });
  return view;
}
async function fill(
  values: {
    supplier?: string;
    reference?: string;
    item?: string;
    quantity?: string;
    cost?: string;
  } = {}
) {
  const {
    supplier = 'sup',
    reference = 'INV-1',
    item = 'flour',
    quantity = '50',
    cost = '850.50',
  } = values;
  fireEvent.change(screen.getByLabelText('Supplier'), { target: { value: supplier } });
  fireEvent.change(screen.getByLabelText(/supplier reference/i), { target: { value: reference } });
  fireEvent.change(screen.getByLabelText('Material 1'), { target: { value: item } });
  fireEvent.change(screen.getByLabelText(/quantity 1/i), { target: { value: quantity } });
  fireEvent.change(screen.getByLabelText(/unit cost 1/i), { target: { value: cost } });
}
const submit = () => userEvent.click(screen.getByRole('button', { name: /record delivery/i }));

describe('TEST-OPW-UI-001 receipt entry', () => {
  it('sends decimal strings with an idempotency key and the department scope, then confirms', async () => {
    const { posts } = await form();
    await fill();
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const { options, url } = posts()[0]!;
    expect(url.pathname).toBe('/api/v1/procurement/receipts');
    expect(options.body).toMatchObject({
      supplierId: 'sup',
      departmentId: 'dep-1',
      supplierReference: 'INV-1',
      lines: [{ itemId: 'flour', quantity: '50', unitCost: '850.50' }],
    });
    expect((options.body as { receivedOn: string }).receivedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(options.idempotencyKey).toBeTruthy();
    expect(options.scope).toEqual({ tenantId: 'ten-1', branchId: 'br-1', departmentId: 'dep-1' });
    const confirmation = await screen.findByRole('status', { name: /saved/i });
    expect(confirmation.textContent).toContain('RCV-000007');
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    expect((screen.getByLabelText(/supplier reference/i) as HTMLInputElement).value).toBe('');
  });

  it.each([
    ['no supplier', { supplier: '' }],
    ['no reference', { reference: '  ' }],
    ['no material', { item: '' }],
    ['a zero quantity', { quantity: '0' }],
    ['a negative quantity', { quantity: '-2' }],
    ['five decimals', { quantity: '1.00001' }],
    ['a fraction of an indivisible item', { item: 'egg', quantity: '1.5' }],
    ['text for cost', { cost: 'free' }],
    ['an empty cost', { cost: '' }],
  ])('blocks %s', async (_n, values) => {
    const { posts } = await form();
    await fill(values);
    await submit();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('adds and removes lines and blocks a repeated material', async () => {
    const { posts } = await form();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: /add line/i }));
    fireEvent.change(screen.getByLabelText('Material 2'), { target: { value: 'flour' } });
    fireEvent.change(screen.getByLabelText(/quantity 2/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/unit cost 2/i), { target: { value: '1' } });
    await submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/once/i);
    await userEvent.click(screen.getByRole('button', { name: /remove line 2/i }));
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
  });

  it('reuses the key when retrying the same delivery, and keeps the input after a failure', async () => {
    let n = 0;
    const { posts } = await form({
      'POST /api/v1/procurement/receipts': () => {
        n += 1;
        if (n < 3)
          throw new ApiError(0, 'CONNECTION_FAILED', 'The result could not be confirmed.', true);
        return receipt();
      },
    });
    await fill();
    await submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be confirmed/i);
    expect((screen.getByLabelText(/quantity 1/i) as HTMLInputElement).value).toBe('50');
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.options.idempotencyKey).toBe(posts()[0]!.options.idempotencyKey);
    fireEvent.change(screen.getByLabelText(/quantity 1/i), { target: { value: '51' } });
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(3));
    expect(posts()[2]!.options.idempotencyKey).not.toBe(posts()[0]!.options.idempotencyKey);
  });

  it('cannot be submitted twice while saving', async () => {
    let release!: (v: unknown) => void;
    const { posts } = await form({
      'POST /api/v1/procurement/receipts': () => new Promise((r) => (release = r)),
    });
    await fill();
    await submit();
    const button = screen.getByRole('button', { name: /saving/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await userEvent.click(button);
    expect(posts()).toHaveLength(1);
    await act(async () => release(receipt()));
  });

  it('disables submit offline, explains why, and keeps the draft across a reload', async () => {
    const view = await form();
    await fill();
    act(() => setOnline(false));
    expect(
      (screen.getByRole('button', { name: /record delivery/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(screen.getByText(/you're offline/i)).toBeTruthy();
    view.unmount();
    act(() => setOnline(true));
    await form();
    expect((screen.getByLabelText(/supplier reference/i) as HTMLInputElement).value).toBe('INV-1');
    expect((screen.getByLabelText(/quantity 1/i) as HTMLInputElement).value).toBe('50');
  });

  it('ignores a corrupt draft', async () => {
    localStorage.setItem('cadence:draft:ten-1:user-1:dep-1:receipt', '{not json');
    await form();
    expect((screen.getByLabelText(/supplier reference/i) as HTMLInputElement).value).toBe('');
  });

  it('is not offered without procurement:create', async () => {
    open({ type: 'STORE', path: '/receipts/new', permissions: ['items:read'], routes: base });
    expect(await screen.findByRole('heading', { name: /access denied/i })).toBeTruthy();
  });
});

describe('TEST-OPW-UI-001 receiving ledger', () => {
  const ledger = async (permissions: string[], routes: Record<string, unknown> = {}) => {
    const view = open({
      type: 'STORE',
      path: '/records',
      permissions,
      routes: { ...base, 'GET /api/v1/procurement/receipts': page([receipt()]), ...routes },
    });
    await screen.findByText('RCV-000007');
    return view;
  };

  it('shows server totals, supplier and material names', async () => {
    await ledger(STORE);
    expect(screen.getByText('NGN 42,525.00')).toBeTruthy();
    expect(screen.getByText('Mill Supplies')).toBeTruthy();
    expect(screen.getByText(/50 KILOGRAM Flour/)).toBeTruthy();
  });

  it('offers reversal only with ledger:reverse, and requires a reason', async () => {
    cleanup();
    await ledger(STORE);
    expect(screen.queryByRole('button', { name: /reverse/i })).toBeNull();
    cleanup();
    const { posts } = await ledger([...STORE, 'ledger:reverse'], {
      'POST /api/v1/procurement/receipts/rc1/reverse': receipt({
        id: 'rc2',
        number: 'RCV-000008',
        reversesReceiptId: 'rc1',
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Reverse RCV-000007' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /confirm reversal/i }));
    expect(posts()).toHaveLength(0);
    await userEvent.type(within(dialog).getByLabelText(/reason/i), 'Wrong delivery');
    await userEvent.click(within(dialog).getByRole('button', { name: /confirm reversal/i }));
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ reason: 'Wrong delivery' }));
  });

  it('shows the server explanation when stock has already been used', async () => {
    await ledger([...STORE, 'ledger:reverse'], {
      'POST /api/v1/procurement/receipts/rc1/reverse': () => {
        throw new ApiError(
          409,
          'STOCK_INSUFFICIENT',
          'There is not enough stock to complete this.'
        );
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Reverse RCV-000007' }));
    await userEvent.type(screen.getByLabelText(/reason/i), 'x');
    await userEvent.click(screen.getByRole('button', { name: /confirm reversal/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not enough stock/i);
  });

  it('marks reversed and reversing receipts and offers no action on them', async () => {
    await ledger([...STORE, 'ledger:reverse'], {
      'GET /api/v1/procurement/receipts': page([
        receipt({ status: 'REVERSED' }),
        receipt({
          id: 'rc2',
          number: 'RCV-000008',
          reversesReceiptId: 'rc1',
          totalAmount: '-42525.0000',
        }),
      ]),
    });
    expect(screen.getByText('Reversed')).toBeTruthy();
    expect(screen.getByText('Reversal')).toBeTruthy();
    expect(screen.getByText('NGN -42,525.00')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reverse rcv/i })).toBeNull();
  });
});

describe('petty cash', () => {
  const expense = (patch: object = {}) => ({
    id: 'ex1',
    number: 'EXP-000001',
    branchId: 'br-1',
    departmentId: 'dep-1',
    category: 'FUEL',
    amount: '4500.0000',
    currency: 'NGN',
    reason: 'Diesel',
    payee: null,
    reference: null,
    status: 'PENDING_APPROVAL',
    decidedByMembershipId: null,
    decidedAt: null,
    decisionNote: null,
    reversesExpenseId: null,
    shiftId: null,
    version: 1,
    createdByMembershipId: 'someone',
    createdAt: '2026-12-10T10:00:00.000Z',
    ...patch,
  });
  const show = async (permissions: string[], routes: Record<string, unknown> = {}) => {
    const view = open({
      type: 'STORE',
      path: '/expenses',
      permissions,
      routes: { ...base, ...routes },
    });
    await screen.findByRole('heading', { name: /petty cash/i });
    return view;
  };

  it('records an expense and reports that it needs approval', async () => {
    const { posts } = await show(['expenses:create'], { 'POST /api/v1/expenses': expense() });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'FUEL' } });
    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: '4500' } });
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'Diesel' } });
    await userEvent.click(screen.getByRole('button', { name: /record expense/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      category: 'FUEL',
      amount: '4500',
      reason: 'Diesel',
    });
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /EXP-000001.*approval/i
    );
  });

  it.each([['0'], ['-1'], ['1.00001'], ['abc'], ['']])(
    'blocks an amount of "%s"',
    async (amount) => {
      const { posts } = await show(['expenses:create']);
      fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: amount } });
      fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'x' } });
      await userEvent.click(screen.getByRole('button', { name: /record expense/i }));
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(posts()).toHaveLength(0);
    }
  );

  it('does not request the list without expenses:read', async () => {
    const { calls } = await show(['expenses:create']);
    expect(calls.some((c) => c.url.pathname === '/api/v1/expenses')).toBe(false);
  });

  it('approves with the version that was read', async () => {
    const { posts } = await show(['expenses:read', 'expenses:approve'], {
      'GET /api/v1/expenses': page([expense({ version: 3 })]),
      'POST /api/v1/expenses/ex1/approve': expense({ status: 'APPROVED', version: 4 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Approve EXP-000001' }));
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ expectedVersion: 3 }));
  });

  it('offers no decision on a decided expense', async () => {
    await show(['expenses:read', 'expenses:approve'], {
      'GET /api/v1/expenses': page([expense({ status: 'APPROVED' })]),
    });
    await screen.findByText('EXP-000001');
    expect(screen.queryByRole('button', { name: /approve|reject/i })).toBeNull();
  });
});
