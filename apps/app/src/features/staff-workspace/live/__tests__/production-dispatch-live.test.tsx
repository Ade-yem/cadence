// @vitest-environment jsdom
/**
 * @file TEST-OPW-UI-002 (production batches) and TEST-OPW-UI-003 (blind intake count).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const options = {
  materials: [{ id: 'flour', name: 'Flour', uom: 'KILOGRAM' }],
  products: [{ id: 'loaf', name: 'Family Loaf', uom: 'EACH' }],
  stores: [{ id: 'st', name: 'Main Store' }],
  dispatch: [{ id: 'di', name: 'Dispatch Bay' }],
};
const batch = (patch: object = {}) => ({
  id: 'b1',
  number: 'BAT-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  sourceDepartmentId: 'st',
  destinationDepartmentId: 'di',
  status: 'POSTED',
  notes: null,
  reversalReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-10T10:00:00.000Z',
  transfer: { id: 't1', number: 'TRF-000001', status: 'PENDING' },
  materials: [{ itemId: 'flour', quantity: '25.0000' }],
  outputs: [
    {
      itemId: 'loaf',
      quantity: '48.0000',
      expectedQuantity: '50.0000',
      yieldVariance: '-2.0000',
      yieldVariancePercent: '-4.0000',
    },
  ],
  waste: [],
  ...patch,
});
const PRODUCER = ['production:read', 'production:create'];

describe('TEST-OPW-UI-002 production batch', () => {
  const form = async (routes: Record<string, unknown> = {}) => {
    const view = open({
      type: 'PRODUCTION',
      path: '/batches/new',
      permissions: PRODUCER,
      routes: {
        'GET /api/v1/production/options': options,
        'POST /api/v1/production/batches': batch(),
        ...routes,
      },
    });
    await screen.findByRole('heading', { name: /record a batch/i });
    await screen.findByLabelText('Material 1');
    return view;
  };
  const set = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const fill = ({ used = '25', made = '48', expected = '50' } = {}) => {
    set('Material 1', 'flour');
    set(/material quantity 1/i, used);
    set('Product 1', 'loaf');
    set(/produced 1/i, made);
    set(/expected 1/i, expected);
  };
  const submit = () => userEvent.click(screen.getByRole('button', { name: /record batch/i }));

  it('preselects the only store and dispatch and submits quantities', async () => {
    const { posts } = await form();
    fill();
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      sourceDepartmentId: 'st',
      destinationDepartmentId: 'di',
      materials: [{ itemId: 'flour', quantity: '25' }],
      outputs: [{ itemId: 'loaf', quantity: '48', expectedQuantity: '50' }],
    });
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /BAT-000001.*TRF-000001/
    );
  });

  it('omits an empty expectation and includes waste with its reason', async () => {
    const { posts } = await form();
    fill({ expected: '' });
    await userEvent.click(screen.getByRole('button', { name: /add waste/i }));
    set('Waste item 1', 'loaf');
    set(/waste quantity 1/i, '2');
    set('Waste reason 1', 'BURNT');
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = posts()[0]!.options.body as { outputs: object[]; waste: object[] };
    expect(body.outputs[0]).not.toHaveProperty('expectedQuantity');
    expect(body.waste).toEqual([{ itemId: 'loaf', quantity: '2', reason: 'BURNT' }]);
  });

  it.each([
    ['a fraction of a loaf', { made: '1.5' }],
    ['a zero output', { made: '0' }],
    ['a fractional expectation', { expected: '2.5' }],
    ['no material quantity', { used: '' }],
  ])('blocks %s', async (_n, values) => {
    const { posts } = await form();
    fill(values);
    await submit();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('shows the material shortage inline and keeps the input', async () => {
    await form({
      'POST /api/v1/production/batches': () => {
        throw new ApiError(
          409,
          'STOCK_INSUFFICIENT',
          'There is not enough stock to complete this.'
        );
      },
    });
    fill();
    await submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/not enough stock/i);
    expect((screen.getByLabelText(/produced 1/i) as HTMLInputElement).value).toBe('48');
  });

  it('shows no prices or costs anywhere', async () => {
    await form();
    expect(document.body.textContent).not.toMatch(/price|cost|NGN|₦/i);
  });

  it('keeps the draft while offline', async () => {
    const view = await form();
    fill();
    act(() => setOnline(false));
    expect(
      (screen.getByRole('button', { name: /record batch/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    view.unmount();
    act(() => setOnline(true));
    await form();
    expect((screen.getByLabelText(/produced 1/i) as HTMLInputElement).value).toBe('48');
  });

  it('filters batches by transfer state and searches by number', async () => {
    open({
      type: 'PRODUCTION',
      path: '/records',
      permissions: PRODUCER,
      routes: {
        'GET /api/v1/production/options': options,
        'GET /api/v1/production/batches': page([
          batch(),
          batch({
            id: 'b2',
            number: 'BAT-000002',
            transfer: { id: 't2', number: 'TRF-000002', status: 'ACCEPTED' },
          }),
        ]),
      },
    });
    await screen.findByText('BAT-000002');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Accepted' }));
    expect(screen.queryByText('BAT-000001')).toBeNull();
    expect(screen.getByText('BAT-000002')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'All' }));
    await user.type(screen.getByRole('textbox', { name: 'Search batches' }), '000001');
    expect(screen.queryByText('BAT-000002')).toBeNull();
    expect(screen.getByText('BAT-000001')).toBeTruthy();
  });

  it('lists past batches with yield and transfer state', async () => {
    open({
      type: 'PRODUCTION',
      path: '/records',
      permissions: PRODUCER,
      routes: {
        'GET /api/v1/production/options': options,
        'GET /api/v1/production/batches': page([batch()]),
      },
    });
    expect(await screen.findByText('BAT-000001')).toBeTruthy();
    expect(screen.getByText(/48 Family Loaf/)).toBeTruthy();
    expect(screen.getByText(/-4%/)).toBeTruthy();
    expect(screen.getByText(/waiting for dispatch/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reverse/i })).toBeNull();
  });
});

const transfer = {
  id: 't1',
  number: 'TRF-000001',
  status: 'PENDING',
  destinationDepartmentId: 'dep-1',
  createdAt: '2026-12-10T10:00:00.000Z',
  lines: [
    { id: 'l1', itemId: 'loaf', itemName: 'Family Loaf', uom: 'EACH' },
    { id: 'l2', itemId: 'roll', itemName: 'Rolls', uom: 'EACH' },
  ],
};
const accepted = {
  id: 't1',
  number: 'TRF-000001',
  status: 'ACCEPTED',
  destinationDepartmentId: 'dep-1',
  discrepancyReason: null,
  lines: [
    {
      id: 'l1',
      itemId: 'loaf',
      submittedQuantity: '48.0000',
      acceptedQuantity: '48.0000',
      discrepancyQuantity: '0.0000',
    },
    {
      id: 'l2',
      itemId: 'roll',
      submittedQuantity: '10.0000',
      acceptedQuantity: '10.0000',
      discrepancyQuantity: '0.0000',
    },
  ],
};
const OFFICER = ['transfer:read', 'transfer:accept'];

describe('TEST-OPW-UI-003 transfer intake', () => {
  const intake = async (routes: Record<string, unknown> = {}, permissions = OFFICER) => {
    const view = open({
      type: 'DISPATCH',
      path: '/transfers',
      permissions,
      routes: {
        'GET /api/v1/transfers/pending': page([transfer]),
        'POST /api/v1/transfers/t1/accept': accepted,
        ...routes,
      },
    });
    await screen.findByText('TRF-000001');
    return view;
  };
  const count = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(new RegExp(`counted ${name}`, 'i')), {
      target: { value },
    });
  const accept = () => userEvent.click(screen.getByRole('button', { name: /accept TRF-000001/i }));

  it('asks for counts without showing what was sent', async () => {
    await intake();
    expect((screen.getByLabelText(/counted family loaf/i) as HTMLInputElement).value).toBe('');
    expect(document.body.textContent).not.toMatch(/48|sent quantity|expected/i);
  });

  it('submits every line and reloads the list', async () => {
    const { posts, calls } = await intake();
    count('family loaf', '48');
    count('rolls', '10');
    await accept();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      lines: [
        { lineId: 'l1', acceptedQuantity: '48' },
        { lineId: 'l2', acceptedQuantity: '10' },
      ],
    });
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /accepted/i
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.url.pathname.endsWith('/pending')).length).toBeGreaterThan(1)
    );
  });

  it.each([
    ['a blank count', ''],
    ['a negative count', '-1'],
    ['a fraction', '1.5'],
  ])('blocks %s', async (_n, value) => {
    const { posts } = await intake();
    count('family loaf', value);
    count('rolls', '10');
    await accept();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('accepts a zero count', async () => {
    const { posts } = await intake();
    count('family loaf', '0');
    count('rolls', '0');
    await accept();
    await waitFor(() => expect(posts()).toHaveLength(1));
  });

  it('when the count differs, locks it and requires a reason', async () => {
    let n = 0;
    const { posts } = await intake({
      'POST /api/v1/transfers/t1/accept': () => {
        n += 1;
        if (n === 1)
          throw new ApiError(
            409,
            'DISCREPANCY_REASON_REQUIRED',
            'Your count differs from what was sent.'
          );
        return { ...accepted, status: 'ACCEPTED_WITH_DISCREPANCY', discrepancyReason: 'Crushed' };
      },
    });
    count('family loaf', '47');
    count('rolls', '10');
    await accept();
    const reason = await screen.findByLabelText(/reason for the difference/i);
    expect((screen.getByLabelText(/counted family loaf/i) as HTMLInputElement).readOnly).toBe(true);
    await accept();
    expect(posts()).toHaveLength(1);
    fireEvent.change(reason, { target: { value: 'Crushed' } });
    await accept();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect((posts()[1]!.options.body as { reason: string }).reason).toBe('Crushed');
    expect((posts()[1]!.options.body as { lines: object[] }).lines).toEqual(
      (posts()[0]!.options.body as { lines: object[] }).lines
    );
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /difference/i
    );
  });

  it('shows no acceptance controls without transfer:accept', async () => {
    await intake({}, ['transfer:read']);
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull();
  });

  it('says so when nothing is waiting', async () => {
    open({ type: 'DISPATCH', path: '/transfers', permissions: OFFICER });
    expect(await screen.findByText(/nothing is waiting/i)).toBeTruthy();
  });

  it('is disabled while offline', async () => {
    await intake();
    act(() => setOnline(false));
    expect(
      (screen.getByRole('button', { name: /accept TRF/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(within(document.body).getByText(/you're offline/i)).toBeTruthy();
  });
});
