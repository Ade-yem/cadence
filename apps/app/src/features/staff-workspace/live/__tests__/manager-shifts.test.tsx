// @vitest-environment jsdom
/** @file Shifts in every department: on duty, assigning, copying, accepting, and the manager's own. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { dayKey, shiftDay } from '../common';
import { nextSlot, restOfWeek } from '../slots';
import { open, page, savedToast, setOnline, type Call } from './harness';
import {
  MANAGER,
  assignment,
  duty,
  handover,
  managerRoutes,
  material,
  onShift,
  purchasing,
} from './manager-fixtures';
import { drawer, shift, submittedShift } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const RECEPTION = duty({
  departmentId: 'rec',
  departmentName: 'Reception',
  departmentType: 'RECEPTION',
});
const PEOPLE = [
  { membershipId: 'm-adeola', displayName: 'Adeola' },
  { membershipId: 'm-tunde', displayName: 'Tunde' },
];
const view = (path: string, routes: Record<string, unknown> = {}, permissions = MANAGER) =>
  open({
    type: 'STORE',
    path,
    permissions,
    routes: managerRoutes({
      'GET /api/v1/shifts/on-duty': [duty(), RECEPTION],
      'GET /api/v1/shifts/assignable': PEOPLE,
      ...routes,
    }),
  });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const without = (...taken: string[]) => MANAGER.filter((p) => !taken.includes(p));
const today = dayKey(new Date());

describe('on duty now', () => {
  it('says who is on, who is next, and what can be done about each', async () => {
    const next = nextSlot(new Date());
    view('/shifts', {
      'GET /api/v1/shifts/on-duty': [
        duty(),
        { ...RECEPTION, shift: onShift('Adeola') },
        duty({ departmentId: 'prod', departmentName: 'Production', shift: onShift('Bola') }),
        duty({
          departmentId: 'disp',
          departmentName: 'Dispatch',
          departmentType: 'DISPATCH',
          shift: onShift('Kamal', 'AWAITING_INCOMING_SIGNOFF'),
        }),
      ],
      'GET /api/v1/shifts/assignments': [
        assignment({ ...next, displayName: 'Tunde', membershipId: 'm-tunde' }),
      ],
    });
    const row = async (name: string) =>
      within(await screen.findByRole('row', { name: new RegExp(`^${name}`) }));
    expect((await row('Store')).getByRole('link', { name: 'Start my shift' })).toBeTruthy();
    expect((await row('Reception')).getByText('On shift', { selector: 'td *' })).toBeTruthy();
    expect((await row('Reception')).getByText(/^Tunde/)).toBeTruthy();
    expect(
      (await row('Production')).getByRole('button', { name: 'Assign Production, next shift' })
    ).toBeTruthy();
    expect(
      (await row('Dispatch'))
        .getByRole('link', { name: 'Count and accept Dispatch' })
        .getAttribute('href')
    ).toBe('/workspace/dep-1/shifts/accept/disp');
  });

  it('opens a past handover with its count', async () => {
    view('/shifts', {
      'GET /api/v1/shifts/handovers': page([handover({ explanation: 'Gave wrong change' })]),
    });
    const table = within(await screen.findByRole('table', { name: 'Handovers' }));
    await waitFor(() => expect(table.getByText('Cash ₦500.00 short')).toBeTruthy());
    await userEvent.click(table.getByRole('button'));
    const dialog = within(await screen.findByRole('dialog', { name: 'Reception handover' }));
    expect(dialog.getByText('₦12,500.00')).toBeTruthy();
    expect(dialog.getByText('₦12,000.00')).toBeTruthy();
    expect(dialog.getByText('Gave wrong change')).toBeTruthy();
  });
});

describe('assigning', () => {
  it('assigns one person to one shift', async () => {
    const { posts, calls } = view('/shifts', {
      'POST /api/v1/shifts/assignments': [assignment()],
    });
    await screen.findByRole('row', { name: /^Reception/ });
    await press('Assign a shift');
    await press('Assign shift');
    expect(screen.getByText('Choose a department')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Department', 'rec');
    await screen.findByRole('option', { name: 'Adeola' });
    expect(
      calls.some(
        (c) =>
          c.url.pathname.endsWith('/assignable') && c.url.searchParams.get('departmentId') === 'rec'
      )
    ).toBe(true);
    type('Shift', 'EVENING');
    type('Person', 'm-adeola');
    await press('Assign shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'rec',
      membershipId: 'm-adeola',
      dates: [today],
      slot: 'EVENING',
    });
    expect((await savedToast()).textContent).toContain('Adeola assigned');
  });

  it('repeats for the rest of the working week', async () => {
    // A day with days left after it, whatever today is.
    let day = today;
    while (new Date(`${day}T00:00:00`).getDay() !== 3) day = shiftDay(day, 1);
    const { posts } = view(`/shifts?view=schedule&day=${day}`, {
      'POST /api/v1/shifts/assignments': [assignment()],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Assign Reception, morning' }));
    await screen.findByRole('option', { name: 'Tunde' });
    type('Person', 'm-tunde');
    await userEvent.click(screen.getByLabelText(/Repeat every working day/));
    await press('Assign shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ dates: restOfWeek(day), slot: 'MORNING' });
    expect(restOfWeek(day)).toHaveLength(4);
  });

  it('shows who has it already, and can take them off', async () => {
    const { calls } = view('/shifts?view=schedule', {
      'GET /api/v1/shifts/assignments': [assignment({ date: today })],
      'DELETE /api/v1/shifts/assignments/a1': null,
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change Reception, morning: Adeola' })
    );
    expect(await screen.findByText('Adeola has this shift')).toBeTruthy();
    await screen.findByRole('option', { name: 'Adeola' });
    type('Person', 'm-adeola');
    await press('Assign shift');
    expect(screen.getByText('Adeola already has this shift')).toBeTruthy();
    await press('Take off');
    expect((await savedToast()).textContent).toContain('Adeola is off the morning');
    expect(calls.filter((c) => c.options.method === 'DELETE')).toHaveLength(1);
  });

  it('explains an empty department, and an answer from the server', async () => {
    view('/shifts', {
      'GET /api/v1/shifts/assignable': (call: Call) =>
        call.url.searchParams.get('departmentId') === 'rec' ? PEOPLE : [],
      'POST /api/v1/shifts/assignments': () => {
        throw new ApiError(409, 'CONFLICT', 'Adeola is already working then.');
      },
    });
    await screen.findByRole('row', { name: /^Reception/ });
    await press('Assign a shift');
    type('Department', 'dep-1');
    expect(await screen.findByText(/Nobody belongs to this department yet/)).toBeTruthy();
    type('Department', 'rec');
    await screen.findByRole('option', { name: 'Adeola' });
    type('Person', 'm-adeola');
    await press('Assign shift');
    expect(await screen.findByText('Adeola is already working then.')).toBeTruthy();
  });

  it('copies a day to the next', async () => {
    const { posts } = view('/shifts?view=schedule', {
      'GET /api/v1/shifts/assignments': [assignment({ date: today })],
      'POST /api/v1/shifts/assignments/copy': [],
    });
    const copy = await screen.findByRole('button', { name: 'Copy to tomorrow' });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(copy);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ from: today, to: shiftDay(today, 1) });
    expect((await savedToast()).textContent).toContain('Copied to tomorrow');
  });

  it('only shows a past day, or a schedule to someone who does not manage staff', async () => {
    view(`/shifts?view=schedule&day=${shiftDay(today, -1)}`);
    await screen.findByRole('table', { name: 'Schedule' });
    expect(screen.queryByRole('button', { name: /^Assign Reception|^Copy/ })).toBeNull();
    cleanup();
    view('/shifts?view=schedule', {}, without('staff:manage'));
    await screen.findByRole('table', { name: 'Schedule' });
    expect(screen.queryByRole('button', { name: /^Assign|^Copy/ })).toBeNull();
  });
});

it('filters past handovers by department on the server', async () => {
  const { calls } = view('/shifts?view=handovers', {
    'GET /api/v1/shifts/handovers': page([handover()]),
  });
  await screen.findByRole('option', { name: 'Reception' });
  type('Department', 'rec');
  await waitFor(() =>
    expect(
      calls.some(
        (c) =>
          c.url.pathname.endsWith('/handovers') && c.url.searchParams.get('departmentId') === 'rec'
      )
    ).toBe(true)
  );
});

describe('accepting for a department with one lead', () => {
  it('says when there is nothing to accept', async () => {
    view('/shifts/accept/rec', {
      'GET /api/v1/shifts/on-duty': [{ ...RECEPTION, shift: onShift('Adeola') }],
    });
    expect(await screen.findByText('There is nothing to accept')).toBeTruthy();
  });

  it('counts that department’s stock and signs its shift, not the manager’s', async () => {
    const PRODUCTION = duty({
      departmentId: 'prod',
      departmentName: 'Production',
      departmentType: 'PRODUCTION',
      shift: onShift('Adedayo', 'AWAITING_INCOMING_SIGNOFF'),
    });
    const { posts, calls } = view('/shifts/accept/prod', {
      'GET /api/v1/shifts/on-duty': [PRODUCTION],
      'GET /api/v1/items': page([material('flour', 'Flour')]),
      'GET /api/v1/shifts/current': submittedShift({
        departmentId: 'prod',
        openedByName: 'Adedayo',
        openedByMembershipId: 'm-adedayo',
        counts: [
          {
            id: 'c1',
            phase: 'CLOSING',
            kind: 'ITEM',
            itemId: 'flour',
            counted: '340.0000',
            currency: null,
          },
        ],
        signatures: [
          {
            id: 's1',
            membershipId: 'm-adedayo',
            role: 'OUTGOING',
            decision: 'SUBMITTED',
            comment: null,
            signedAt: '2026-12-22T12:00:00.000Z',
            signedByName: 'Adedayo',
          },
        ],
      }),
      'GET /api/v1/shifts/sh1/reconciliation': {
        shiftId: 'sh1',
        status: 'AWAITING_INCOMING_SIGNOFF',
        hasVariance: false,
        lines: [
          {
            kind: 'ITEM',
            itemId: 'flour',
            label: 'Flour',
            currency: null,
            expected: '340.0000',
            counted: '340.0000',
            variance: '0.0000',
          },
        ],
      },
      'POST /api/v1/shifts/sh1/co-sign': shift({ status: 'SEALED' }),
    });
    expect(await screen.findByRole('heading', { name: 'Production handover' })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('Flour counted'), { target: { value: '340' } });
    await userEvent.click(screen.getByRole('button', { name: /^Accept/ }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.url.pathname).toBe('/api/v1/shifts/sh1/co-sign');
    expect(posts()[0]!.options.body).toEqual({
      decision: 'CO_SIGNED',
      counts: [{ kind: 'ITEM', itemId: 'flour', counted: '340' }],
      expectedVersion: 2,
    });
    expect(calls.some((c) => c.path.endsWith('/cash'))).toBe(false);
    // Accepting for them does not start a shift there in the manager's name.
    expect(posts()).toHaveLength(1);
    expect(
      calls.some(
        (c) =>
          c.url.pathname.endsWith('/shifts/current') &&
          c.url.searchParams.get('departmentId') === 'prod'
      )
    ).toBe(true);
    // Back on Shifts.
    expect(await screen.findByRole('heading', { name: 'Shifts' })).toBeTruthy();
  });

  it('is refused without shifts:seal', async () => {
    view('/shifts/accept/rec', {}, without('shifts:seal'));
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
  });
});

describe('my shift', () => {
  it('starts with a count of materials and cash together', async () => {
    const { posts } = view('/shift', {
      'GET /api/v1/items': page([material('flour', 'Flour')]),
      'POST /api/v1/shifts/open': shift(),
    });
    await screen.findByLabelText('Flour counted');
    type('Flour counted', '340');
    await press('Start shift');
    expect(posts()).toHaveLength(0);
    type(/^Cash.* counted$/, '15000');
    await press('Start shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      counts: [
        { kind: 'ITEM', itemId: 'flour', counted: '340' },
        { kind: 'CASH', counted: '15000' },
      ],
    });
  });

  it('adds up what was done on the shift', async () => {
    view('/shift', {
      'GET /api/v1/shifts/current': shift(),
      'GET /api/v1/shifts/sh1/reconciliation': {
        shiftId: 'sh1',
        status: 'OPEN',
        hasVariance: false,
        lines: [],
      },
      'GET /api/v1/shifts/sh1/cash': drawer(),
      'GET /api/v1/procurement/purchase-orders/summary': purchasing(),
    });
    expect((await screen.findByText('Deliveries received')).nextSibling!.textContent).toBe('2');
    expect(screen.getByText('Cash paid out').nextSibling!.textContent).toBe('₦2,000.00');
  });
});
