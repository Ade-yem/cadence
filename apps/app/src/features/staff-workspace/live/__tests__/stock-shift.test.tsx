// @vitest-environment jsdom
/**
 * @file The shift page of a department that counts stock: starting, counting and handing over, and
 * the next lead's own count.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline } from './harness';
import { PRODUCER, summary } from './production-fixtures';
import { shift, submittedShift } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const item = (id: string, name: string, uom: string) => ({
  id,
  tenantId: 'ten-1',
  itemType: 'RAW_MATERIAL',
  name,
  sku: null,
  uom,
  status: 'ACTIVE',
  currency: null,
  sellingPrice: null,
});
const line = (itemId: string, label: string, expected: string, counted = '0.0000') => ({
  kind: 'ITEM',
  itemId,
  label,
  currency: null,
  expected,
  counted,
  variance: `${Number(counted) - Number(expected)}.0000`,
});
const reconciliation = (flour = '0.0000', sugar = '0.0000') => ({
  shiftId: 'sh1',
  status: 'OPEN',
  hasVariance: true,
  lines: [line('sugar', 'Sugar', '54.0000', sugar), line('flour', 'Flour', '344.0000', flour)],
});
const count = (itemId: string, counted: string) => ({
  id: `c-${itemId}`,
  phase: 'CLOSING' as const,
  kind: 'ITEM' as const,
  itemId,
  counted,
  currency: null,
});
const signed = (patch: object = {}) =>
  submittedShift({
    openedByName: 'Adedayo',
    counts: [count('flour', '340.0000'), count('sugar', '54.0000')],
    signatures: [
      {
        id: 's1',
        membershipId: 'm1',
        role: 'OUTGOING',
        decision: 'SUBMITTED',
        comment: 'Bag split',
        signedAt: '2026-12-22T12:00:00.000Z',
        signedByName: 'Adedayo',
      },
    ],
    ...patch,
  });

const view = async (current: unknown, extra: Record<string, unknown> = {}, who = 'm1') => {
  const result = open({
    type: 'PRODUCTION',
    path: '/shift',
    permissions: PRODUCER,
    routes: {
      'GET /api/v1/items': page([
        item('sugar', 'Sugar', 'KILOGRAM'),
        item('flour', 'Flour', 'KILOGRAM'),
      ]),
      'GET /api/v1/shifts/current': current,
      'GET /api/v1/shifts/previous': null,
      'GET /api/v1/shifts/sh1/reconciliation': reconciliation(),
      'GET /api/v1/production/summary': summary(),
      'GET /api/v1/me': { activeContext: { membershipId: who } },
      ...extra,
    },
  });
  await screen.findByRole('heading', { name: 'Shift' });
  return result;
};
const set = async (label: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const items = (flour: string, sugar: string) => [
  { kind: 'ITEM', itemId: 'flour', counted: flour },
  { kind: 'ITEM', itemId: 'sugar', counted: sugar },
];

describe('starting a shift', () => {
  it('needs every material counted, showing the last count beside it', async () => {
    const { posts } = await view(null, {
      'GET /api/v1/shifts/previous': signed({
        status: 'SEALED',
        sealedAt: '2026-12-22T13:00:00.000Z',
      }),
      'POST /api/v1/shifts/open': shift(),
    });
    expect(await screen.findByText('340 kg at last count')).toBeTruthy();
    await set('Flour counted', '340');
    await press('Start shift');
    expect(screen.getByText('Enter what you counted, or 0')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await set('Sugar counted', '54');
    await press('Start shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      counts: items('340', '54'),
    });
    expect((await savedToast()).textContent).toContain('Shift started');
  });

  it('says what to do when there is nothing to count', async () => {
    await view(null, { 'GET /api/v1/items': page([]) });
    expect(await screen.findByText('There is nothing to count yet')).toBeTruthy();
  });
});

describe('handing over', () => {
  it('shows what should be there and what was done on the shift', async () => {
    await view(shift());
    expect(await screen.findByText('344 kg')).toBeTruthy();
    expect((await screen.findByText('Batches recorded')).nextSibling!.textContent).toBe('2');
    expect(screen.getByText('3 Family Loaf')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/cash|₦/i);
  });

  it('needs an explanation for a difference', async () => {
    const { posts } = await view(shift(), { 'POST /api/v1/shifts/sh1/draft-handover': signed() });
    await set('Flour counted', '340');
    await set('Sugar counted', '54');
    expect(screen.getByText('4 kg short')).toBeTruthy();
    await press('Hand over');
    expect(screen.getByText('Explain the difference before you hand over')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await set('What happened to the Flour?', 'Bag split');
    await press('Hand over');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      expectedVersion: 1,
      counts: items('340', '54'),
      explanation: 'Bag split',
    });
  });

  it('asks for one too when something was recorded meanwhile', async () => {
    await view(shift(), {
      'POST /api/v1/shifts/sh1/draft-handover': () => {
        throw new ApiError(422, 'SHIFT_VARIANCE_REASON_REQUIRED', 'Explain it.');
      },
    });
    await set('Flour counted', '344');
    await set('Sugar counted', '54');
    await press('Hand over');
    expect(await screen.findByLabelText('What happened to the stock?')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Flour counted').value).toBe('344');
  });

  it('waits for the next lead afterwards, with nothing left to change', async () => {
    await view(signed(), {
      'GET /api/v1/shifts/sh1/reconciliation': reconciliation('340.0000', '54.0000'),
    });
    expect(await screen.findByText('Waiting for the next lead to count and accept')).toBeTruthy();
    expect(screen.getByText('Bag split')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('accepting', () => {
  const routes = {
    'GET /api/v1/shifts/sh1/reconciliation': reconciliation('340.0000', '54.0000'),
    'POST /api/v1/shifts/sh1/co-sign': signed({ status: 'SEALED' }),
    'POST /api/v1/shifts/open': shift(),
  };

  it('accepts only the same count, then starts the next shift from it', async () => {
    const { posts } = await view(signed(), routes, 'm2');
    await set('Flour counted', '344');
    await set('Sugar counted', '54');
    await press('Accept and start my shift');
    expect(screen.getByText('Not what Adedayo counted. Count again.')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await set('Flour counted', '340');
    await press('Accept and start my shift');
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts().map((p) => p.options.body)).toEqual([
      { decision: 'CO_SIGNED', counts: items('340', '54'), expectedVersion: 2 },
      { departmentId: 'dep-1', counts: items('340', '54') },
    ]);
  });

  it('says so when the handover was accepted but the next shift did not start', async () => {
    await view(
      signed(),
      {
        ...routes,
        'POST /api/v1/shifts/open': () => {
          throw new Error('Network down');
        },
      },
      'm2'
    );
    await set('Flour counted', '340');
    await set('Sugar counted', '54');
    await press('Accept and start my shift');
    expect(await screen.findByText(/your shift did not start/)).toBeTruthy();
  });

  it('sends it back with what was counted', async () => {
    const { posts } = await view(signed(), routes, 'm2');
    await screen.findByLabelText('Flour counted');
    await press('My count is different');
    const dialog = within(await screen.findByRole('dialog', { name: 'My count is different' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Send back' }));
    expect(dialog.getByText('Say what you counted')).toBeTruthy();
    await set('What did you count?', '338 kg of flour');
    await userEvent.click(dialog.getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      decision: 'DISPUTED',
      comment: '338 kg of flour',
      expectedVersion: 2,
    });
  });
});

describe('a blind count, in Dispatch', () => {
  const hidden = {
    shiftId: 'sh1',
    status: 'OPEN',
    hasVariance: null,
    lines: [
      { ...line('roll', 'Butter Rolls', '0.0000'), expected: null, variance: null },
      { ...line('loaf', 'Family Loaf', '0.0000'), expected: null, variance: null },
    ],
  };
  const found = (loaves: string) => ({
    shiftId: 'sh1',
    status: 'DRAFT_HANDOVER',
    hasVariance: loaves !== '205.0000',
    lines: [
      line('loaf', 'Family Loaf', '205.0000', loaves),
      line('roll', 'Butter Rolls', '28.0000', '28.0000'),
    ],
  });
  const goods = page(
    [item('loaf', 'Family Loaf', 'EACH'), item('roll', 'Butter Rolls', 'EACH')].map((i) => ({
      ...i,
      itemType: 'FINISHED_GOOD',
    }))
  );
  const dispatch = async (current: unknown, extra: Record<string, unknown> = {}) => {
    const result = open({
      type: 'DISPATCH',
      path: '/shift',
      permissions: ['items:read', 'fulfillment:read', 'shifts:read', 'shifts:open', 'shifts:seal'],
      routes: {
        'GET /api/v1/items': goods,
        'GET /api/v1/shifts/current': current,
        'GET /api/v1/shifts/previous': null,
        'GET /api/v1/shifts/sh1/reconciliation': hidden,
        'GET /api/v1/fulfillment/summary': {
          batchesAccepted: 2,
          ordersFulfilled: 3,
          ordersWaiting: 1,
        },
        'GET /api/v1/me': { activeContext: { membershipId: 'm1' } },
        ...extra,
      },
    });
    await screen.findByRole('heading', { name: 'Shift' });
    return result;
  };

  it('keeps the last count out of sight when a shift starts', async () => {
    await dispatch(null, {
      'GET /api/v1/shifts/previous': signed({
        status: 'SEALED',
        sealedAt: '2026-12-22T13:00:00.000Z',
        counts: [count('loaf', '205.0000')],
      }),
    });
    await screen.findByLabelText('Family Loaf counted');
    expect(screen.getByText('Last lead')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/205|at last count/);
  });

  it('shows no expected figure, and saves the count before anything else', async () => {
    let saved = false;
    const draft = shift({ status: 'DRAFT_HANDOVER', version: 2 });
    const { posts } = await dispatch(() => (saved ? draft : shift()), {
      'GET /api/v1/shifts/sh1/reconciliation': () => (saved ? found('204.0000') : hidden),
      'POST /api/v1/shifts/sh1/count': () => {
        saved = true;
        return draft;
      },
    });
    await screen.findByLabelText('Family Loaf counted');
    expect((await screen.findByText('Orders still waiting')).nextSibling!.textContent).toBe('1');
    expect(document.body.textContent).not.toMatch(/Should be|Difference|cash|₦/i);
    await set('Family Loaf counted', '204');
    await press('Save count');
    expect(screen.getByText('Count every item before you save')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await set('Butter Rolls counted', '28');
    await press('Save count');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      expectedVersion: 1,
      counts: [
        { kind: 'ITEM', itemId: 'roll', counted: '28' },
        { kind: 'ITEM', itemId: 'loaf', counted: '204' },
      ],
    });
    expect((await screen.findAllByText('1 short')).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Family Loaf counted')).toBeNull();
  });

  it('needs an explanation for a saved count that is off', async () => {
    const { posts } = await dispatch(shift({ status: 'DRAFT_HANDOVER', version: 2 }), {
      'GET /api/v1/shifts/sh1/reconciliation': found('204.0000'),
      'POST /api/v1/shifts/sh1/draft-handover': signed(),
    });
    await screen.findByLabelText('What happened to the Family Loaf?');
    await press('Hand over');
    expect(screen.getByText('Explain the difference before you hand over')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await set('What happened to the Family Loaf?', 'One crushed');
    await press('Hand over');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ expectedVersion: 2, explanation: 'One crushed' });
  });

  it('hands over a matching count without asking anything', async () => {
    const { posts } = await dispatch(shift({ status: 'DRAFT_HANDOVER', version: 2 }), {
      'GET /api/v1/shifts/sh1/reconciliation': found('205.0000'),
      'POST /api/v1/shifts/sh1/draft-handover': signed(),
    });
    expect(await screen.findByText(/Everything matches/)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    await press('Hand over');
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ expectedVersion: 2 }));
  });
});
