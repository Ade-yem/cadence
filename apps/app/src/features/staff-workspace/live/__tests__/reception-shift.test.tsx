// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception shift page: opening the drawer, what it should hold,
 * cash taken out, and the two-person handover from count to acceptance.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, savedToast, setOnline } from './harness';
import {
  RECEPTIONIST,
  drawer,
  expense,
  outflow,
  shift,
  submittedShift,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const without = (...permissions: string[]) => RECEPTIONIST.filter((p) => !permissions.includes(p));
const view = async (
  current: unknown,
  extra: Record<string, unknown> = {},
  permissions = RECEPTIONIST
) => {
  const result = open({
    type: 'RECEPTION',
    path: '/shift',
    permissions,
    routes: {
      'GET /api/v1/shifts/current': current,
      'GET /api/v1/shifts/previous': null,
      'GET /api/v1/shifts/sh1/cash': drawer(),
      'GET /api/v1/me': { activeContext: { membershipId: 'm1' } },
      ...extra,
    },
  });
  await screen.findByRole('heading', { name: 'Shift' });
  return result;
};
/** The signed-in person did not submit the handover, so they are the one accepting it. */
const INCOMING = { 'GET /api/v1/me': { activeContext: { membershipId: 'm2' } } };
const formNamed = async (name: string) => within(await screen.findByRole('form', { name }));
const set = (scope: ReturnType<typeof within>, label: string | RegExp, value: string) =>
  fireEvent.change(scope.getByLabelText(label), { target: { value } });
const press = (scope: ReturnType<typeof within>, name: string) =>
  userEvent.click(scope.getByRole('button', { name }));

describe('Reception shift with no open shift', () => {
  const closed = submittedShift({ status: 'SEALED', sealedAt: new Date().toISOString() });

  it('opens a shift with the cash that was counted', async () => {
    let opened = false;
    const { posts } = await view(null, {
      'GET /api/v1/shifts/current': () => (opened ? shift() : null),
      'POST /api/v1/shifts/open': () => {
        opened = true;
        return shift();
      },
    });
    const form = await formNamed('Open a shift');
    set(form, 'Cash in the drawer now', '10000');
    await waitFor(() => expect(form.getByRole<HTMLButtonElement>('button').disabled).toBe(false));
    await press(form, 'Open shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      counts: [{ kind: 'CASH', counted: '10000' }],
    });
    expect((await savedToast()).textContent).toContain('Shift opened');
    expect(await screen.findByRole('form', { name: 'Count and hand over' })).toBeTruthy();
  });

  it('carries over the last count and says who closed the last shift', async () => {
    await view(null, {
      'GET /api/v1/shifts/previous': {
        ...closed,
        signatures: [
          { ...closed.signatures[0]!, signedByName: 'Adeola' },
          {
            ...closed.signatures[0]!,
            id: 's2',
            role: 'INCOMING',
            decision: 'CO_SIGNED',
            membershipId: 'm2',
            signedByName: 'Tunde',
          },
        ],
      },
    });
    const field = await screen.findByLabelText<HTMLInputElement>('Cash in the drawer now');
    await waitFor(() => expect(field.value).toBe('13600'));
    expect(screen.getByText(/^Adeola’s shift closed .* and was accepted by Tunde\.$/)).toBeTruthy();
    expect(screen.getByText(/Carried over from the last count/)).toBeTruthy();
  });

  it('refuses a float it cannot read', async () => {
    const { posts } = await view(null);
    const form = await formNamed('Open a shift');
    set(form, 'Cash in the drawer now', '12,000');
    await waitFor(() => expect(form.getByRole<HTMLButtonElement>('button').disabled).toBe(false));
    await press(form, 'Open shift');
    expect(form.getByText('Enter the cash you counted, without commas')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('cannot open a shift without shifts:open', async () => {
    await view(null, {}, without('shifts:open'));
    expect(await screen.findByText(/You can’t open a shift/)).toBeTruthy();
  });
});

describe('Reception open shift', () => {
  it('shows the drawer as a sum, exactly as the server adds it up', async () => {
    await view(shift());
    await screen.findByText('Should be in the drawer');
    const part = (label: string) =>
      screen.getByText(label, { selector: 'dt, dt *' }).closest('div')!.textContent;
    expect(part('Opening float')).toContain('₦10,000.00');
    expect(part('Cash sales')).toContain('₦4,000.00');
    expect(part('Cash repayments')).toContain('₦500.00');
    expect(part('Cash paid out')).toContain('₦2,000.00');
    expect(part('Should be in the drawer')).toContain('₦12,500.00');
    const also = within(screen.getByRole('region', { name: 'Also recorded this shift' }));
    expect(also.getByText('Bank transfers').nextSibling!.textContent).toBe('₦600.00');
    expect(also.getByText('Sold on credit').nextSibling!.textContent).toBe('₦3,000.00');
    expect(also.getByText('Orders still unpaid').nextSibling!.textContent).toBe('₦1,200.00');
    expect(also.queryByText(/waiting for approval/)).toBeNull();
  });

  it('lists the cash that left, who has it and what is still undecided', async () => {
    await view(shift(), {
      'GET /api/v1/shifts/sh1/cash': drawer({
        awaitingApproval: '7000.0000',
        outflows: [
          outflow(),
          outflow({ id: 'e2', status: 'PENDING_APPROVAL', reason: 'New oven tray' }),
          outflow({
            id: 'e3',
            kind: 'HANDOVER',
            reason: 'To bank',
            payee: 'Adeyinka',
            awaitingReceipt: true,
          }),
        ],
      }),
    });
    const table = within(await screen.findByRole('table', { name: 'Cash paid out' }));
    expect(table.getByRole('row', { name: /Generator fuel/ }).textContent).toMatch(
      /Paid to Bola OkaforFuel, .*Approved₦2,000\.00/
    );
    expect(table.getByRole('row', { name: /New oven tray/ }).textContent).toContain(
      'Waiting for approval'
    );
    expect(table.getByRole('row', { name: /To bank/ }).textContent).toMatch(
      /Given to Adeyinka.*Not confirmed yet/
    );
    expect(screen.getByText(/still counted in the drawer/).nextSibling!.textContent).toBe(
      '₦7,000.00'
    );
  });

  it('works out the difference as the count is typed', async () => {
    await view(shift());
    const form = await formNamed('Count and hand over');
    set(form, 'Cash you counted', '12300');
    expect(form.getByText('Difference').nextSibling!.textContent).toBe('₦200.00 short');
    expect(form.getByLabelText('What happened?')).toBeTruthy();
    set(form, 'Cash you counted', '12500');
    expect(form.getByText('Difference').nextSibling!.textContent).toBe('None');
    expect(form.queryByLabelText('What happened?')).toBeNull();
  });

  it('hands over a drawer that balances', async () => {
    let current = shift();
    const { posts } = await view(() => current, {
      'POST /api/v1/shifts/sh1/draft-handover': () => (current = submittedShift()),
    });
    const form = await formNamed('Count and hand over');
    set(form, 'Cash you counted', '12500');
    await press(form, 'Hand over');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/shifts/sh1/draft-handover');
    expect(posts()[0]!.options.body).toEqual({
      expectedVersion: 1,
      counts: [{ kind: 'CASH', counted: '12500' }],
    });
    expect(await screen.findByText('Waiting for the next lead to count and accept')).toBeTruthy();
  });

  it('requires a count, and an explanation when it differs', async () => {
    const { posts } = await view(shift(), {
      'POST /api/v1/shifts/sh1/draft-handover': submittedShift(),
    });
    const form = await formNamed('Count and hand over');
    await press(form, 'Hand over');
    expect(form.getByText('Enter the cash you counted, without commas')).toBeTruthy();
    set(form, 'Cash you counted', '12000');
    await press(form, 'Hand over');
    expect(form.getByText('Explain the difference before you hand over')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    set(form, 'What happened?', 'Short change given');
    await press(form, 'Hand over');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ explanation: 'Short change given' });
  });

  it('reads the drawer again when a sale arrived while counting', async () => {
    let expected = '12500.0000';
    await view(shift(), {
      'GET /api/v1/shifts/sh1/cash': () => drawer({ expected }),
      'POST /api/v1/shifts/sh1/draft-handover': () => {
        expected = '13700.0000';
        throw new ApiError(422, 'SHIFT_VARIANCE_REASON_REQUIRED', 'Explain any variance.');
      },
    });
    const form = await formNamed('Count and hand over');
    set(form, 'Cash you counted', '12500');
    await press(form, 'Hand over');
    expect(await form.findByText('₦1,200.00 short')).toBeTruthy();
    expect(form.getByLabelText('What happened?')).toBeTruthy();
  });

  it('explains itself to someone who may not see the drawer', async () => {
    await view(shift(), {}, without('expenses:create'));
    expect(await screen.findByText('You can’t see the drawer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Record cash taken out' })).toBeNull();
  });

  it('reports a shift that cannot be loaded and tries again', async () => {
    let fail = true;
    await view(() => {
      if (fail) throw new ApiError(500, 'INTERNAL', 'Shift service down.');
      return shift();
    });
    expect(await screen.findByText('Shift service down.')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Should be in the drawer')).toBeTruthy();
  });
});

describe('Reception cash taken out', () => {
  const take = async (extra: Record<string, unknown> = {}, cash = drawer()) => {
    const result = await view(shift(), {
      'GET /api/v1/shifts/sh1/cash': cash,
      'GET /api/v1/expenses/recipients': [
        { membershipId: 'm9', displayName: 'Adeyinka', roleName: 'Manager' },
      ],
      'POST /api/v1/expenses': expense(),
      ...extra,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Record cash taken out' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Record cash taken out' }));
    return { ...result, dialog };
  };

  it('records spending and shows what stays in the drawer', async () => {
    const { posts, dialog } = await take();
    set(dialog, 'Amount', '800');
    expect(dialog.getByText('After this').nextSibling!.textContent).toBe('₦11,700.00');
    set(dialog, 'Category', 'UTILITIES');
    set(dialog, 'What it was for', 'Gas');
    set(dialog, 'Paid to', 'Tunde');
    await press(dialog, 'Save');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      kind: 'SPENDING',
      category: 'UTILITIES',
      amount: '800',
      reason: 'Gas',
      payee: 'Tunde',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await savedToast()).textContent).toContain('taken out of the drawer');
  });

  it('says when a manager must approve the amount first', async () => {
    const { dialog } = await take({
      'POST /api/v1/expenses': expense({ status: 'PENDING_APPROVAL', amount: '6000.0000' }),
    });
    expect(dialog.getByText('Amounts over ₦5,000.00 wait for a manager’s approval.')).toBeTruthy();
    set(dialog, 'Amount', '6000');
    expect(dialog.getByText('After approval')).toBeTruthy();
    set(dialog, 'Category', 'FUEL');
    set(dialog, 'What it was for', 'Diesel');
    set(dialog, 'Paid to', 'Total');
    await press(dialog, 'Save');
    expect((await savedToast()).textContent).toContain('waiting for approval');
  });

  it('gives cash to a named person, who will confirm it', async () => {
    const { posts, dialog } = await take();
    await userEvent.click(dialog.getByLabelText('Give to someone'));
    set(dialog, 'Amount', '5000');
    await press(dialog, 'Save');
    expect(dialog.getByText('Choose who took the cash')).toBeTruthy();
    await dialog.findByRole('option', { name: 'Adeyinka, Manager' });
    set(dialog, 'Given to', 'm9');
    expect(dialog.getByText('They are asked to confirm they received it.')).toBeTruthy();
    set(dialog, /^Reason/, 'To bank');
    await press(dialog, 'Save');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      kind: 'HANDOVER',
      category: 'OTHER',
      amount: '5000',
      reason: 'To bank',
      recipientMembershipId: 'm9',
    });
  });

  it('names someone who is not on the staff list', async () => {
    const { posts, dialog } = await take();
    await userEvent.click(dialog.getByLabelText('Give to someone'));
    set(dialog, 'Amount', '100');
    set(dialog, 'Given to', 'other');
    await press(dialog, 'Save');
    expect(dialog.getByText('Enter who took the cash')).toBeTruthy();
    set(dialog, 'Their name', 'Bola Okafor');
    await press(dialog, 'Save');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({
      payee: 'Bola Okafor',
      reason: 'Cash handed over',
    });
  });

  it('cannot take out more than the drawer has', async () => {
    const { posts, dialog } = await take();
    set(dialog, 'Amount', '12500.01');
    expect(dialog.getByText('The drawer has ₦12,500.00')).toBeTruthy();
    await press(dialog, 'Save');
    expect(posts()).toHaveLength(0);
  });

  it('marks every missing answer beside its field', async () => {
    const { posts, dialog } = await take();
    await press(dialog, 'Save');
    for (const message of [
      'Enter an amount above zero, without commas',
      'Choose a category',
      'Say what it was for',
      'Enter who was paid',
    ])
      expect(dialog.getByText(message, { selector: 'p' })).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('shows the refusal when someone else took the last of the cash', async () => {
    const { dialog } = await take({
      'POST /api/v1/expenses': () => {
        throw new ApiError(422, 'DRAWER_INSUFFICIENT', 'The drawer only has ₦50.00.');
      },
    });
    set(dialog, 'Amount', '100');
    set(dialog, 'Category', 'FUEL');
    set(dialog, 'What it was for', 'Diesel');
    set(dialog, 'Paid to', 'Total');
    await press(dialog, 'Save');
    expect(await dialog.findByText('The drawer only has ₦50.00.')).toBeTruthy();
  });

  it('can be closed without recording', async () => {
    const { posts, dialog } = await take();
    await press(dialog, 'Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts()).toHaveLength(0);
  });
});

describe('Reception handover', () => {
  const matching = submittedShift({
    counts: [...shift().counts, { ...submittedShift().counts[1]!, counted: '12500.0000' }],
    signatures: [
      { ...submittedShift().signatures[0]!, signedByName: 'Adeola', comment: 'All counted' },
    ],
  });

  it('keeps the outgoing lead waiting, with the count they gave and no way to change it', async () => {
    await view(submittedShift());
    expect(await screen.findByText('Your shift stays open until they do.')).toBeTruthy();
    const count = within(screen.getByRole('region', { name: 'Your count' }));
    expect(count.getByText('You counted').nextSibling!.textContent).toBe('₦13,600.00');
    expect(count.getByText('Difference').nextSibling!.textContent).toBe('₦1,100.00 over');
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record cash taken out' })).toBeNull();
  });

  it('recognises the submitter by membership, whoever opened the shift', async () => {
    await view(
      submittedShift({
        openedByMembershipId: 'm7',
        signatures: [{ ...submittedShift().signatures[0]!, membershipId: 'm1' }],
      })
    );
    expect(await screen.findByText('Your shift stays open until they do.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Accept the drawer' })).toBeNull();
  });

  it('lets the next lead accept with their own matching count', async () => {
    let current: unknown = matching;
    const { posts } = await view(() => current, {
      ...INCOMING,
      'POST /api/v1/shifts/sh1/co-sign': () => {
        current = null;
        return shift({ status: 'SEALED' });
      },
    });
    const form = await formNamed('Accept the drawer');
    expect(screen.getByText('Adeola is handing over to you, Sam Staff.')).toBeTruthy();
    expect(screen.getByText('All counted')).toBeTruthy();
    set(form, 'Cash you counted', '12500');
    await press(form, 'Accept and close shift');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/shifts/sh1/co-sign');
    expect(posts()[0]!.options.body).toEqual({
      decision: 'CO_SIGNED',
      cashCounted: '12500',
      expectedVersion: 2,
    });
    expect(await screen.findByRole('form', { name: 'Open a shift' })).toBeTruthy();
  });

  it('refuses a missing count and one that does not match', async () => {
    const { posts } = await view(matching, INCOMING);
    const form = await formNamed('Accept the drawer');
    await press(form, 'Accept and close shift');
    expect(form.getByText('Enter the cash you counted, without commas')).toBeTruthy();
    set(form, 'Cash you counted', '12400');
    expect(form.getByText('This does not match. Count again, or report a problem.')).toBeTruthy();
    await press(form, 'Accept and close shift');
    expect(posts()).toHaveLength(0);
  });

  it('sends the drawer back with what is wrong', async () => {
    const { posts } = await view(matching, {
      ...INCOMING,
      'POST /api/v1/shifts/sh1/co-sign': shift({ status: 'DISPUTED', version: 3 }),
    });
    const form = await formNamed('Accept the drawer');
    await press(form, 'Report a problem');
    const dialog = within(await screen.findByRole('dialog', { name: 'Report a problem' }));
    await press(dialog, 'Send back');
    expect(dialog.getByText('Say what is wrong')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    set(dialog, 'What is wrong?', 'Two orders missing');
    await press(dialog, 'Send back');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      decision: 'DISPUTED',
      comment: 'Two orders missing',
      expectedVersion: 2,
    });
    expect((await savedToast()).textContent).toContain('Sent back to Adeola');
  });

  it('shows the server refusal when the same person tries to accept', async () => {
    await view(matching, {
      ...INCOMING,
      'POST /api/v1/shifts/sh1/co-sign': () => {
        throw new ApiError(403, 'SCOPE_FORBIDDEN', 'A different staff member must co-sign.');
      },
    });
    const form = await formNamed('Accept the drawer');
    set(form, 'Cash you counted', '12500');
    await press(form, 'Accept and close shift');
    expect(await form.findByText('A different staff member must co-sign.')).toBeTruthy();
  });

  it('hides accepting without shifts:seal', async () => {
    await view(matching, INCOMING, without('shifts:seal'));
    expect(await screen.findByText('Adeola’s shift stays open until they do.')).toBeTruthy();
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('asks the outgoing lead to count again, with what was reported', async () => {
    const { posts } = await view(
      shift({
        status: 'DISPUTED',
        version: 3,
        signatures: [
          ...matching.signatures,
          {
            ...matching.signatures[0]!,
            id: 's2',
            membershipId: 'm2',
            role: 'INCOMING',
            decision: 'DISPUTED',
            comment: 'Two orders missing',
            signedByName: 'Tunde',
          },
        ],
      }),
      { 'POST /api/v1/shifts/sh1/draft-handover': submittedShift({ version: 4 }) }
    );
    expect(await screen.findByText('Tunde reported a problem with the drawer')).toBeTruthy();
    expect(screen.getByText('“Two orders missing”')).toBeTruthy();
    const form = await formNamed('Count and hand over');
    set(form, 'Cash you counted', '12500');
    await press(form, 'Hand over');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ expectedVersion: 3 });
  });
});
