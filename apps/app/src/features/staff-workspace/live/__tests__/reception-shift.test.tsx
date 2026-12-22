// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception shift page: totals, the cash drawer and outflows,
 * and the two-person handover from submission to acceptance.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';
import {
  RECEPTIONIST,
  expense,
  order,
  paidOrder,
  payment,
  shift,
  submittedShift,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const SINCE = '2026-12-22T06:00:00.000Z';
const orders = [
  paidOrder({
    id: 'a',
    number: 'ORD-000001',
    createdAt: '2026-12-22T07:00:00.000Z',
    totalAmount: '4000.0000',
    payments: [
      payment({ tenderType: 'CASH', amount: '4000.0000', createdAt: '2026-12-22T07:00:00.000Z' }),
    ],
  }),
  order({
    id: 'b',
    number: 'ORD-000002',
    customerId: 'ade',
    customerName: 'Ade Stores',
    createdAt: '2026-12-22T08:00:00.000Z',
    payments: [
      payment({
        tenderType: 'TRANSFER',
        amount: '600.0000',
        bankReference: 'T1',
        createdAt: '2026-12-22T08:01:00.000Z',
      }),
      payment({ tenderType: 'DEBT', amount: '3000.0000', createdAt: '2026-12-22T08:02:00.000Z' }),
    ],
  }),
  order({ id: 'old', number: 'ORD-000000', createdAt: '2026-12-21T08:00:00.000Z' }),
];
// Opening 10,000 + cash 4,000 − approved outflow 1,500 = 12,500 expected.
const expenses = page([expense({ createdAt: '2026-12-22T09:00:00.000Z' })]);

const view = async (
  current: unknown,
  extra: Record<string, unknown> = {},
  permissions = RECEPTIONIST
) => {
  const result = open({
    type: 'RECEPTION',
    path: '/shift',
    permissions: [...permissions, 'expenses:read'],
    routes: {
      'GET /api/v1/orders': page(orders),
      'GET /api/v1/expenses': expenses,
      'GET /api/v1/shifts/current': current,
      ...extra,
    },
  });
  await screen.findByRole('heading', { name: 'Shift' });
  return result;
};
const confirmTotals = async (within_: HTMLElement) => {
  for (const box of within(within_).getAllByRole('checkbox')) await userEvent.click(box);
};

describe('Reception shift with no open shift', () => {
  it('opens a shift with the opening float', async () => {
    let opened = false;
    const { posts } = await view(null, {
      'GET /api/v1/shifts/current': () => (opened ? shift() : null),
      'POST /api/v1/shifts/open': () => {
        opened = true;
        return shift();
      },
    });
    fireEvent.change(await screen.findByLabelText(/opening float/i), {
      target: { value: '10000' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Open shift' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      counts: [{ kind: 'CASH', counted: '10000' }],
    });
    expect(await screen.findByText('Shift opened.')).toBeTruthy();
    expect(await screen.findByRole('form', { name: /submit handover/i })).toBeTruthy();
  });

  it('rejects an invalid float', async () => {
    const { posts } = await view(null);
    fireEvent.change(await screen.findByLabelText(/opening float/i), {
      target: { value: '12,000' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Open shift' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/opening cash float/i);
    expect(posts()).toHaveLength(0);
  });

  it('cannot open a shift without shifts:open', async () => {
    await view(
      null,
      {},
      RECEPTIONIST.filter((p) => p !== 'shifts:open')
    );
    expect(await screen.findByText(/you cannot open one/i)).toBeTruthy();
  });
});

describe('Reception open shift', () => {
  it('totals cash, transfers and credit from this shift only', async () => {
    await view(shift());
    const strip = await screen.findByLabelText('Current shift totals');
    expect(within(strip).getByText('Cash received').nextSibling!.textContent).toBe('₦4,000.00');
    expect(within(strip).getByText('Bank transfers received').nextSibling!.textContent).toBe(
      '₦600.00'
    );
    expect(within(strip).getByText('Credit accrued').nextSibling!.textContent).toBe('₦3,000.00');
  });

  it('derives the expected cash from the float, cash received and approved outflows', async () => {
    await view(shift());
    const drawer = (await screen.findByRole('heading', { name: 'Cash drawer' })).closest(
      'section'
    )!;
    const fact = (name: string) =>
      within(drawer).getByText(name, { selector: 'dt' }).nextSibling!.textContent;
    expect(fact('Opening float')).toBe('₦10,000.00');
    expect(fact('Cash received')).toBe('₦4,000.00');
    expect(fact('Cash outflows')).toBe('−₦1,500.00');
    expect(fact('Expected cash')).toBe('₦12,500.00');
    expect(fact('Counted cash')).toBe('—');
    expect(within(drawer).getByRole('list', { name: 'Recorded cash outflows' })).toBeTruthy();
    expect(within(drawer).getByText('Bola Okafor')).toBeTruthy();
  });

  it('shows the live difference as the count is typed', async () => {
    await view(shift());
    const form = await screen.findByRole('form', { name: /submit handover/i });
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12300' },
    });
    const drawer = screen.getByRole('heading', { name: 'Cash drawer' }).closest('section')!;
    expect(within(drawer).getByText('Difference').nextSibling!.textContent).toBe('−₦200.00');
    expect(within(form).getByLabelText(/explain the difference/i)).toBeTruthy();
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12500' },
    });
    expect(within(drawer).getByText('Difference').nextSibling!.textContent).toBe('₦0.00');
    expect(within(form).queryByLabelText(/explain the difference/i)).toBeNull();
  });

  it('submits a balanced handover with the confirmed totals', async () => {
    const { posts } = await view(shift(), {
      'POST /api/v1/shifts/sh1/draft-handover': submittedShift(),
    });
    const form = await screen.findByRole('form', { name: /submit handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12500' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/shifts/sh1/draft-handover');
    expect(posts()[0]!.options.body).toEqual({
      expectedVersion: 1,
      counts: [{ kind: 'CASH', counted: '12500' }],
    });
    expect(await screen.findByText(/stays open until the incoming lead accepts/i)).toBeTruthy();
  });

  it('requires every total to be confirmed first', async () => {
    const { posts } = await view(shift());
    const form = await screen.findByRole('form', { name: /submit handover/i });
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12500' },
    });
    await userEvent.click(within(form).getAllByRole('checkbox')[0]!);
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/confirm each shift total/i);
    expect(posts()).toHaveLength(0);
  });

  it('requires a count and an explanation for a difference', async () => {
    const { posts } = await view(shift());
    const form = await screen.findByRole('form', { name: /submit handover/i });
    await confirmTotals(form);
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/physical cash count/i);
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12000' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/explain the difference/i);
    expect(posts()).toHaveLength(0);
    fireEvent.change(within(form).getByLabelText(/explain the difference/i), {
      target: { value: 'Short change given' },
    });
  });

  it('sends the explanation with an unbalanced handover', async () => {
    const { posts } = await view(shift(), {
      'POST /api/v1/shifts/sh1/draft-handover': submittedShift(),
    });
    const form = await screen.findByRole('form', { name: /submit handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12000' },
    });
    fireEvent.change(within(form).getByLabelText(/explain the difference/i), {
      target: { value: 'Short change given' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ explanation: 'Short change given' });
  });

  it('asks for an explanation when the server insists on one', async () => {
    await view(shift(), {
      'POST /api/v1/shifts/sh1/draft-handover': () => {
        throw new ApiError(422, 'SHIFT_VARIANCE_REASON_REQUIRED', 'Explain any variance.');
      },
    });
    const form = await screen.findByRole('form', { name: /submit handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12500' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    expect(await screen.findByText('Explain any variance.')).toBeTruthy();
    expect(await within(form).findByLabelText(/explain the difference/i)).toBeTruthy();
  });

  it('records a cash outflow and says when a manager must approve it', async () => {
    const { posts } = await view(shift(), {
      'POST /api/v1/expenses': expense({
        id: 'e9',
        status: 'PENDING_APPROVAL',
        amount: '800.0000',
        payee: 'Tunde',
        reason: 'Gas',
        createdAt: '2026-12-22T10:00:00.000Z',
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: /record cash outflow/i }));
    const form = screen.getByRole('form', { name: /record cash outflow/i });
    fireEvent.change(within(form).getByLabelText(/amount/i), { target: { value: '800' } });
    fireEvent.change(within(form).getByLabelText(/paid to/i), { target: { value: 'Tunde' } });
    fireEvent.change(within(form).getByLabelText(/category/i), { target: { value: 'UTILITIES' } });
    fireEvent.change(within(form).getByLabelText(/what was it for/i), { target: { value: 'Gas' } });
    await userEvent.click(within(form).getByRole('button', { name: /save cash outflow/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      category: 'UTILITIES',
      amount: '800',
      reason: 'Gas',
      payee: 'Tunde',
    });
    expect(
      await screen.findByText(/leaves the drawer total once a manager approves/i)
    ).toBeTruthy();
    expect(
      screen.getByText(/₦800\.00 in cash outflows is awaiting manager approval/i)
    ).toBeTruthy();
    // Pending outflows are listed but not deducted.
    const drawer = screen.getByRole('heading', { name: 'Cash drawer' }).closest('section')!;
    expect(within(drawer).getByText('Expected cash').nextSibling!.textContent).toBe('₦12,500.00');
  });

  it.each([
    ['no amount', '', 'Tunde', 'Gas', /positive amount/i],
    ['no payee', '100', '', 'Gas', /who was paid/i],
    ['no reason', '100', 'Tunde', '', /who was paid/i],
  ])('blocks an outflow with %s', async (_n, amount, payee, reason, message) => {
    const { posts } = await view(shift());
    await userEvent.click(await screen.findByRole('button', { name: /record cash outflow/i }));
    const form = screen.getByRole('form', { name: /record cash outflow/i });
    fireEvent.change(within(form).getByLabelText(/amount/i), { target: { value: amount } });
    fireEvent.change(within(form).getByLabelText(/paid to/i), { target: { value: payee } });
    fireEvent.change(within(form).getByLabelText(/what was it for/i), {
      target: { value: reason },
    });
    await userEvent.click(within(form).getByRole('button', { name: /save cash outflow/i }));
    expect((await within(form).findByRole('alert')).textContent).toMatch(message);
    expect(posts()).toHaveLength(0);
  });

  it('can cancel recording an outflow', async () => {
    await view(shift());
    await userEvent.click(await screen.findByRole('button', { name: /record cash outflow/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: /record cash outflow/i })).toBeNull();
  });

  it('hides outflow recording without expenses:create', async () => {
    await view(
      shift(),
      {},
      RECEPTIONIST.filter((p) => p !== 'expenses:create')
    );
    await screen.findByRole('heading', { name: 'Cash drawer' });
    expect(screen.queryByRole('button', { name: /record cash outflow/i })).toBeNull();
  });

  it('reports a shift that cannot be loaded and retries', async () => {
    let fail = true;
    await view(null, {
      'GET /api/v1/shifts/current': () => {
        if (fail) throw new ApiError(500, 'INTERNAL', 'Shift service down.');
        return shift();
      },
    }).catch(() => undefined);
    expect(await screen.findByText('Shift service down.')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Shift open')).toBeTruthy();
  });
});

describe('Reception handover: outgoing lead waits', () => {
  it('keeps the shift open and lists the orders handed over', async () => {
    await view(submittedShift());
    expect(await screen.findByText(/stays open until another receptionist accepts/i)).toBeTruthy();
    expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/awaiting acceptance/i);
    const handed = screen.getByRole('region', { name: 'Orders handed over' });
    expect(within(handed).getByRole('link', { name: 'ORD-000001' }).getAttribute('href')).toBe(
      '/workspace/dep-1/records/a?from=shift'
    );
    expect(within(handed).queryByRole('link', { name: 'ORD-000000' })).toBeNull();
    expect(screen.queryByRole('button', { name: /accept and sign/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /record cash outflow/i })).toBeNull();
  });

  it('reports the count the outgoing lead submitted', async () => {
    await view(submittedShift());
    const drawer = (await screen.findByRole('heading', { name: 'Cash drawer' })).closest(
      'section'
    )!;
    expect(within(drawer).getByText('Counted cash').nextSibling!.textContent).toBe('₦13,600.00');
    expect(within(drawer).getByText('Difference').nextSibling!.textContent).toBe('+₦1,100.00');
  });
});

describe('Reception handover: incoming lead reviews', () => {
  const incoming = (patch: object = {}) =>
    submittedShift({ openedByName: 'Tunde Ajayi', ...patch });
  const counted = incoming({
    counts: [
      ...shift().counts,
      {
        id: 'c2',
        phase: 'CLOSING',
        kind: 'CASH',
        itemId: null,
        counted: '12500.0000',
        currency: 'NGN',
      },
    ],
  });

  it('accepts and signs after confirming totals and counting the drawer', async () => {
    const { posts } = await view(counted, {
      'POST /api/v1/shifts/sh1/co-sign': shift({ status: 'SEALED' }),
    });
    const form = await screen.findByRole('form', { name: /accept handover/i });
    expect(within(form).getByRole('button', { name: 'Accept and sign' })).toBeTruthy();
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/independent cash count/i), {
      target: { value: '12500' },
    });
    await userEvent.click(within(form).getByRole('button', { name: 'Accept and sign' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/shifts/sh1/co-sign');
    expect(posts()[0]!.options.body).toEqual({
      decision: 'CO_SIGNED',
      expectedVersion: 2,
      comment: 'Independent count: 12500',
    });
    expect(await screen.findByText('Shift closed. The handover was accepted.')).toBeTruthy();
  });

  it('asks the incoming lead to acknowledge a variance', async () => {
    await view(incoming());
    const form = await screen.findByRole('form', { name: /accept handover/i });
    expect(
      within(form).getByRole('button', { name: 'Acknowledge variance and sign' })
    ).toBeTruthy();
  });

  it('refuses a count that differs from the submitted count', async () => {
    const { posts } = await view(counted);
    const form = await screen.findByRole('form', { name: /accept handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/independent cash count/i), {
      target: { value: '12400' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /sign/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /differs from the submitted count/i
    );
    expect(posts()).toHaveLength(0);
  });

  it('requires the totals and a count before signing', async () => {
    const { posts } = await view(counted);
    const form = await screen.findByRole('form', { name: /accept handover/i });
    await userEvent.click(within(form).getByRole('button', { name: /sign/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/confirm each shift total/i);
    await confirmTotals(form);
    await userEvent.click(within(form).getByRole('button', { name: /sign/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/independent cash count/i);
    expect(posts()).toHaveLength(0);
  });

  it('flags a discrepancy and returns the handover for review', async () => {
    const { posts } = await view(counted, {
      'POST /api/v1/shifts/sh1/co-sign': incoming({ status: 'DISPUTED', version: 3 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Flag a discrepancy' }));
    await userEvent.click(screen.getByRole('button', { name: 'Return for review' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/describe the discrepancy/i);
    expect(posts()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/describe the discrepancy/i), {
      target: { value: 'Two orders missing' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Return for review' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      decision: 'DISPUTED',
      expectedVersion: 2,
      comment: 'Two orders missing',
    });
    expect(await screen.findByText('Handover returned for review.')).toBeTruthy();
  });

  it('shows the server refusal when the same person tries to co-sign', async () => {
    await view(incoming({ openedByName: 'Someone Else' }), {
      'POST /api/v1/shifts/sh1/co-sign': () => {
        throw new ApiError(
          403,
          'SCOPE_FORBIDDEN',
          'A different staff member must co-sign the handover.'
        );
      },
    });
    const form = await screen.findByRole('form', { name: /accept handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/independent cash count/i), {
      target: { value: '13600' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /sign/i }));
    expect(await screen.findByText(/a different staff member must co-sign/i)).toBeTruthy();
  });

  it('hides the sign controls without shifts:seal', async () => {
    await view(
      incoming(),
      {},
      RECEPTIONIST.filter((p) => p !== 'shifts:seal')
    );
    await screen.findByRole('heading', { name: 'Shift handover' });
    expect(screen.queryByRole('form', { name: /accept handover/i })).toBeNull();
  });
});

describe('Reception handover: who may sign', () => {
  it('uses the membership id from /me, so the submitter never sees the sign controls', async () => {
    // Tunde opened the shift but this signed-in user (m2) submitted the handover.
    await view(
      submittedShift({
        openedByName: 'Tunde Ajayi',
        signatures: [{ ...submittedShift().signatures[0]!, membershipId: 'm2' }],
      }),
      { 'GET /api/v1/me': { activeContext: { membershipId: 'm2' } } }
    );
    expect(await screen.findByText(/stays open until another receptionist accepts/i)).toBeTruthy();
    expect(screen.queryByRole('form', { name: /accept handover/i })).toBeNull();
  });
});

describe('Reception handover: returned for review and next shift', () => {
  it('lets the outgoing lead resubmit a disputed handover', async () => {
    const { posts } = await view(shift({ status: 'DISPUTED', version: 3 }), {
      'POST /api/v1/shifts/sh1/draft-handover': submittedShift({ version: 4 }),
    });
    expect(await screen.findByText(/flagged a discrepancy/i)).toBeTruthy();
    const form = screen.getByRole('form', { name: /submit handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/physical cash count/i), {
      target: { value: '12500' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /submit handover/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ expectedVersion: 3 });
  });

  it('offers to open the next shift once the handover is accepted', async () => {
    const counted = submittedShift({ openedByName: 'Tunde Ajayi' });
    let sealed = false;
    const { posts } = await view(counted, {
      'GET /api/v1/shifts/current': () => (sealed ? null : counted),
      'POST /api/v1/shifts/sh1/co-sign': () => {
        sealed = true;
        return shift({ status: 'SEALED', openedByName: 'Tunde Ajayi' });
      },
      'POST /api/v1/shifts/open': shift({ id: 'sh2' }),
    });
    const form = await screen.findByRole('form', { name: /accept handover/i });
    await confirmTotals(form);
    fireEvent.change(within(form).getByLabelText(/independent cash count/i), {
      target: { value: '13600' },
    });
    await userEvent.click(within(form).getByRole('button', { name: /sign/i }));
    expect(await screen.findByRole('heading', { name: 'Open next shift' })).toBeTruthy();
    expect((screen.getByLabelText(/opening float/i) as HTMLInputElement).value).toBe('13600.0000');
    expect(SINCE).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open shift' }));
    await waitFor(() => expect(posts().some((p) => p.path === '/api/v1/shifts/open')).toBe(true));
  });
});
