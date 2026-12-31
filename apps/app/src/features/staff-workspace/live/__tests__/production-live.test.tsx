// @vitest-environment jsdom
/**
 * @file TEST-OPW-UI-002: the Production overview, recording a batch, batch records, sending to
 * Dispatch and the logs.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline, type Call } from './harness';
import { PRODUCER, batch, options, sentTransfer, summary } from './production-fixtures';
import { shift } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const LIST = 'GET /api/v1/production/batches';
const CREATE = 'POST /api/v1/production/batches';
const SEND = 'POST /api/v1/production/batches/b1/send';
const view = (path: string, routes: Record<string, unknown> = {}, permissions = PRODUCER) =>
  open({
    type: 'PRODUCTION',
    path,
    permissions,
    routes: {
      'GET /api/v1/production/options': options(),
      'GET /api/v1/production/summary': summary(),
      'GET /api/v1/shifts/current': null,
      'GET /api/v1/me': { activeContext: { membershipId: 'm1' } },
      ...routes,
    },
  });
const set = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

describe('recording a batch', () => {
  const form = async (routes: Record<string, unknown> = {}) => {
    const result = view('/batches/new', { [CREATE]: batch(), ...routes });
    await screen.findByLabelText('Material 1');
    return result;
  };
  const fill = ({ used = '64', left = '344', made = '148', expected = '150' } = {}) => {
    set('Material 1', 'flour');
    set('Flour used', used);
    set('Flour counted left', left);
    set('Product 1', 'loaf');
    set('Family Loaf made', made);
    set('Family Loaf expected', expected);
  };

  it('sends what was used, counted and made, and opens the records', async () => {
    const { posts } = await form();
    fill();
    expect(screen.getByText('344 kg')).toBeTruthy();
    expect(screen.getByText('2 fewer')).toBeTruthy();
    await press('Record batch');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      sourceDepartmentId: 'st',
      materials: [{ itemId: 'flour', quantity: '64', countedLeft: '344' }],
      outputs: [{ itemId: 'loaf', quantity: '148', expectedQuantity: '150' }],
    });
    expect((await savedToast()).textContent).toContain('BAT-000061 recorded');
    expect(await screen.findByRole('heading', { name: 'Batch records' })).toBeTruthy();
  });

  it('includes waste with its reason and leaves out an empty expectation', async () => {
    const { posts } = await form();
    fill({ expected: '' });
    await press('Add waste');
    set('Wasted item 1', 'loaf');
    set('Family Loaf wasted', '3');
    set('Why Family Loaf was wasted', 'BURNT');
    await press('Record batch');
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = posts()[0]!.options.body as { outputs: object[]; waste: object[] };
    expect(body.outputs[0]).not.toHaveProperty('expectedQuantity');
    expect(body.waste).toEqual([{ itemId: 'loaf', quantity: '3', reason: 'BURNT' }]);
  });

  it('asks what happened when less is left than there should be', async () => {
    const { posts } = await form();
    fill({ left: '340' });
    expect(screen.getAllByText('4 kg short').length).toBeGreaterThan(0);
    await press('Record batch');
    expect(screen.getByText('Say what happened before you record the batch')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    set('What happened to the Flour?', 'Bag split');
    await press('Record batch');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ differenceReason: 'Bag split' });
  });

  it('asks too when only the server knows the stock moved, and shows its new figure', async () => {
    let stock = '408.0000';
    const { posts } = await form({
      'GET /api/v1/production/options': () =>
        options({ stock: [{ departmentId: 'st', itemId: 'flour', quantity: stock }] }),
      [CREATE]: () => {
        if (stock === '410.0000') return batch();
        stock = '410.0000';
        throw new ApiError(409, 'DISCREPANCY_REASON_REQUIRED', 'Say what happened.');
      },
    });
    fill();
    await press('Record batch');
    expect(await screen.findByText('346 kg')).toBeTruthy();
    set('What happened to the Flour?', 'Counted twice');
    await press('Record batch');
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.options.body).toMatchObject({ differenceReason: 'Counted twice' });
  });

  it('will not take more than the store has', async () => {
    const { posts } = await form();
    fill({ used: '640' });
    expect(screen.getByText('Only 408 kg in store')).toBeTruthy();
    await press('Record batch');
    expect(posts()).toHaveLength(0);
  });

  it('marks every blank field and saves nothing', async () => {
    const { posts } = await form();
    await press('Record batch');
    expect(screen.getAllByText('Choose a material')).toHaveLength(2);
    expect(screen.getAllByText('Choose a product')).toHaveLength(2);
    expect(screen.getByRole('alert').textContent).toContain('Nothing was saved');
    expect(posts()).toHaveLength(0);
  });

  it('keeps the input when the server refuses', async () => {
    await form({
      [CREATE]: () => {
        throw new ApiError(409, 'STOCK_INSUFFICIENT', 'There is not enough stock.');
      },
    });
    fill();
    await press('Record batch');
    expect((await screen.findByRole('alert')).textContent).toContain('not enough stock');
    expect(screen.getByLabelText<HTMLInputElement>('Family Loaf made').value).toBe('148');
  });

  it('asks which store only when there are several', async () => {
    const { posts } = await form({
      'GET /api/v1/production/options': options({
        stores: [
          { id: 'st', name: 'Main Store' },
          { id: 'st2', name: 'Cold Store' },
        ],
        stock: [{ departmentId: 'st2', itemId: 'flour', quantity: '408.0000' }],
      }),
    });
    set('Materials taken from', 'st2');
    fill();
    await press('Record batch');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ sourceDepartmentId: 'st2' });
  });

  it('keeps the draft while offline', async () => {
    const result = await form();
    fill();
    act(() => setOnline(false));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record batch' }).disabled).toBe(
      true
    );
    result.unmount();
    act(() => setOnline(true));
    await form();
    expect(screen.getByLabelText<HTMLInputElement>('Family Loaf made').value).toBe('148');
  });

  it('can load the choices again after a failure', async () => {
    let fail = true;
    view('/batches/new', {
      'GET /api/v1/production/options': () => {
        if (fail) throw new Error('Network down');
        return options();
      },
    });
    await screen.findByText('Couldn’t load the materials and products');
    fail = false;
    await press('Try again');
    expect(await screen.findByLabelText('Material 1')).toBeTruthy();
  });
});

describe('batch records', () => {
  const batches = (rows: unknown[]) => ({
    [LIST]: ({ url }: Call) =>
      page(url.searchParams.get('stage') === 'NOT_SENT' ? rows.slice(0, 1) : rows),
  });

  it('asks the server for a status and a search', async () => {
    const { calls } = view('/records', batches([batch()]));
    await screen.findByRole('table', { name: 'Batches' });
    set('Status', 'ACCEPTED');
    await userEvent.type(screen.getByLabelText('Batch number or product'), 'loaf');
    await waitFor(() =>
      expect(
        calls.some(
          ({ url }) =>
            url.searchParams.get('stage') === 'ACCEPTED' &&
            url.searchParams.get('search') === 'loaf'
        )
      ).toBe(true)
    );
  });

  it('opens a batch with what was made, used, counted and wasted', async () => {
    const [flour] = batch().materials;
    view(
      '/records',
      batches([
        batch({
          differenceReason: 'Bag split',
          materials: [{ ...flour!, countedLeft: '340.0000' }],
          waste: [
            {
              itemId: 'loaf',
              itemName: 'Family Loaf',
              uom: 'EACH',
              quantity: '3.0000',
              reason: 'BURNT',
              note: null,
            },
          ],
        }),
      ])
    );
    await userEvent.click(await screen.findByRole('button', { name: 'BAT-000061' }));
    const drawer = within(await screen.findByRole('dialog', { name: 'BAT-000061' }));
    expect(drawer.getByText('Made when you send it')).toBeTruthy();
    expect(drawer.getByText('2 fewer')).toBeTruthy();
    expect(drawer.getByText('4 kg short')).toBeTruthy();
    expect(drawer.getByText('“Bag split”')).toBeTruthy();
    expect(drawer.getByText('3, burnt')).toBeTruthy();
  });

  it('opens the batch a log entry links to, even when it is not on this page', async () => {
    view('/records?batch=b1', { ...batches([]), 'GET /api/v1/production/batches/b1': batch() });
    expect(await screen.findByRole('dialog', { name: 'BAT-000061' })).toBeTruthy();
  });

  it('sends a batch once it is confirmed', async () => {
    let sent = false;
    const { posts } = view('/records', {
      [LIST]: ({ url }: Call) =>
        page(
          sent
            ? url.searchParams.get('stage')
              ? []
              : [batch({ transfer: sentTransfer('PENDING') })]
            : [batch()]
        ),
      [SEND]: () => {
        sent = true;
        return batch({ transfer: sentTransfer('PENDING') });
      },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Send BAT-000061 to Dispatch' })
    );
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Send BAT-000061 to Dispatch?' })
    );
    const confirm = dialog.getByRole<HTMLButtonElement>('button', { name: 'Send to Dispatch' });
    await waitFor(() => expect(confirm.disabled).toBe(false));
    await userEvent.click(confirm);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ destinationDepartmentId: 'di' });
    expect((await savedToast()).textContent).toContain('BAT-000061 sent to Dispatch');
    await waitFor(() => expect(screen.queryByText('Ready to send')).toBeNull());
    expect(screen.getAllByText('Waiting for Dispatch').length).toBeGreaterThan(1);
  });

  it('asks where to send it only when there are several places', async () => {
    const { posts } = view('/records', {
      ...batches([batch()]),
      'GET /api/v1/production/options': options({
        dispatch: [
          { id: 'di', name: 'Dispatch Bay' },
          { id: 'di2', name: 'Shop' },
        ],
      }),
      [SEND]: batch({ transfer: sentTransfer('PENDING') }),
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Send BAT-000061 to Dispatch' })
    );
    const place = await screen.findByLabelText('Send to');
    const confirm = () =>
      userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Send to Dispatch' })
      );
    await confirm();
    expect(screen.getByText('Choose where it goes')).toBeTruthy();
    fireEvent.change(place, { target: { value: 'di2' } });
    await confirm();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ destinationDepartmentId: 'di2' });
  });

  it('offers no sending without transfer:create', async () => {
    view(
      '/records',
      batches([batch()]),
      PRODUCER.filter((p) => p !== 'transfer:create')
    );
    await screen.findByText('Ready to send');
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
  });
});

describe('Production overview', () => {
  it('shows the shift, what to send, what was made and what is left', async () => {
    const { calls } = view('', {
      'GET /api/v1/shifts/current': shift(),
      [LIST]: page([batch()]),
    });
    expect(await screen.findByText(/^On shift since/)).toBeTruthy();
    expect(await screen.findByText('148 Family Loaf')).toBeTruthy();
    const made = within(await screen.findByRole('table', { name: 'Made today' }));
    expect(await made.findByText('2 fewer')).toBeTruthy();
    const left = within(screen.getByRole('table', { name: 'Materials left' }));
    expect((await left.findByText('408 kg')).closest('tr')!.textContent).not.toContain('Out');
    expect(left.getByText('Bread nylon').closest('tr')!.textContent).toContain('Out');
    expect(document.body.textContent).not.toMatch(/price|cost|NGN|₦/i);
    expect(calls.some(({ path }) => /orders|expenses|\/cash/.test(path))).toBe(false);
  });

  it('asks for a shift first, and explains an empty day', async () => {
    view('', {
      'GET /api/v1/production/summary': summary({ products: [], waste: [] }),
      'GET /api/v1/production/options': options({ materials: [], stock: [] }),
    });
    expect(await screen.findByText('No shift is open')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start shift' })).toBeTruthy();
    expect(await screen.findByText('No batches yet today')).toBeTruthy();
    expect(await screen.findByText('No materials set up')).toBeTruthy();
    expect(screen.queryByText('Ready to send')).toBeNull();
  });
});

it('the logs link a batch to its record and have no amounts', async () => {
  view('/history', {
    'GET /api/v1/activity': {
      data: [
        {
          id: 'a1',
          type: 'BATCH_RECORDED',
          status: 'RECORDED',
          title: 'BAT-000061 recorded',
          detail: '148 Family Loaf',
          amount: null,
          currency: null,
          departmentId: 'dep-1',
          actorName: 'Adedayo',
          departmentName: 'Production',
          occurredAt: '2026-12-10T10:00:00.000Z',
          target: { kind: 'batch', id: 'b1' },
        },
      ],
      page: { nextCursor: null, limit: 50 },
    },
  });
  const link = await screen.findByRole('link', { name: /BAT-000061 recorded/ });
  expect(link.getAttribute('href')).toBe('/workspace/dep-1/records?batch=b1');
  expect(screen.queryByRole('columnheader', { name: 'Amount' })).toBeNull();
});
