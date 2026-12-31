/** @file Who is on duty, who is next, assigning people, and how past handovers came out. */
import React, { useId, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  SHIFT_SLOTS,
  type AssignablePersonDto,
  type DutyDto,
  type HandoverRowDto,
  type ShiftSlot,
} from '@repo/shared';
import {
  Button,
  CheckField,
  DataTable,
  Facts,
  Modal,
  ModalFooter,
  Notice,
  Section,
  SelectField,
  Shortfall,
  Status,
  TextField,
} from '@repo/ui/kit';
import { formatMoney, scaled } from '../../../api/decimal';
import { parseAssignable, parseAssignments, parseDuty } from '../../../api/operations';
import { dateOnly, dayKey, isDayKey, measure, shiftDay, whenExactly } from '../common';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { nextSlot, restOfWeek, slotHours, slotName, slotStart } from '../slots';
import { handoverResult } from './model';
import { base } from './purchasing';

/** Departments with shifts, the shift open in each, and who has the next one. */
export function useDuty(context: LiveContext) {
  const [next] = useState(() => nextSlot(new Date()));
  const duty = useResource(context, '/api/v1/shifts/on-duty', parseDuty);
  const plan = useResource(
    context,
    `/api/v1/shifts/assignments?from=${next.date}&to=${next.date}`,
    parseAssignments
  );
  return {
    next,
    rows: duty.data && plan.data ? duty.data : null,
    error: duty.error ?? plan.error,
    whoIsNext: (departmentId: string) =>
      plan.data?.find((a) => a.departmentId === departmentId && a.slot === next.slot)?.displayName,
    reload: () => {
      duty.reload();
      plan.reload();
    },
  };
}

export interface Opening {
  departmentId: string;
  date: string;
  slot: ShiftSlot;
}

export function DutyTable({
  context,
  duty,
  onAssign,
}: {
  context: LiveContext;
  duty: ReturnType<typeof useDuty>;
  onAssign: (opening: Opening) => void;
}): React.ReactElement {
  const { session } = context;
  const { next } = duty;
  const assigns = can(session, 'staff:manage');
  const action = (row: DutyDto) => {
    const own = row.departmentId === session.departmentId;
    if (row.shift?.status === 'AWAITING_INCOMING_SIGNOFF' && can(session, 'shifts:seal'))
      return (
        <Link
          aria-label={`Count and accept ${row.departmentName}`}
          to={own ? `${base(context)}/shift` : `${base(context)}/shifts/accept/${row.departmentId}`}
        >
          Count and accept
        </Link>
      );
    if (!row.shift && own && can(session, 'shifts:open'))
      return <Link to={`${base(context)}/shift`}>Start my shift</Link>;
    if (assigns && !duty.whoIsNext(row.departmentId))
      return (
        <button
          type="button"
          className="cd-row-open"
          aria-label={`Assign ${row.departmentName}, next shift`}
          onClick={() => onAssign({ departmentId: row.departmentId, ...next })}
        >
          Assign
        </button>
      );
    if (!row.shift) return null;
    return row.shift.status === 'DISPUTED' ? (
      <Status tone="problem">Counting again</Status>
    ) : row.shift.status === 'OPEN' ? (
      <Status tone="done">On shift</Status>
    ) : (
      <Status tone="waiting">Handing over</Status>
    );
  };
  return (
    <DataTable
      label="Shifts on now"
      rows={duty.rows}
      rowKey={(row) => row.departmentId}
      error={duty.error}
      onRetry={duty.reload}
      empty={{
        title: 'No departments run shifts yet',
        text: 'The owner can add departments.',
      }}
      columns={[
        { key: 'department', header: 'Department', phone: 'title', cell: (r) => r.departmentName },
        {
          key: 'who',
          header: 'On shift',
          phone: 'detail',
          cell: (r) => r.shift?.openedByName ?? 'Nobody',
        },
        {
          key: 'since',
          header: 'Since',
          cell: (r) => (r.shift ? whenExactly(r.shift.openedAt) : '–'),
        },
        {
          key: 'next',
          header: 'Next',
          phone: 'status',
          phoneLabel: 'Next',
          cell: (r) => {
            const who = duty.whoIsNext(r.departmentId);
            return who ? (
              `${who}, ${next.date === dayKey(new Date()) ? '' : 'tomorrow '}${slotStart(next.slot)}`
            ) : (
              <Shortfall>Nobody yet</Shortfall>
            );
          },
        },
        { key: 'action', header: '', numeric: true, phone: 'value', cell: action },
      ]}
    />
  );
}

export function AssignDrawer({
  context,
  departments,
  opening,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  departments: readonly DutyDto[];
  opening: Partial<Opening>;
  onClose: () => void;
  /** Called with the day that changed. */
  onSaved: (date: string) => void;
}): React.ReactElement {
  const formId = useId();
  const [today] = useState(() => dayKey(new Date()));
  const [departmentId, setDepartmentId] = useState(opening.departmentId ?? '');
  const [date, setDate] = useState(opening.date ?? today);
  const [slot, setSlot] = useState<ShiftSlot>(opening.slot ?? 'MORNING');
  const [person, setPerson] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [checked, setChecked] = useState(false);
  const assign = useSubmit(context);
  const remove = useSubmit(context);
  const online = useOnline();
  const validDay = isDayKey(date) && date >= today;
  const people = useResource<AssignablePersonDto[]>(
    context,
    `/api/v1/shifts/assignable?departmentId=${departmentId}`,
    parseAssignable,
    Boolean(departmentId)
  );
  const plan = useResource(
    context,
    `/api/v1/shifts/assignments?from=${date}&to=${date}`,
    parseAssignments,
    validDay
  );
  const current = plan.data?.find((a) => a.departmentId === departmentId && a.slot === slot);
  const week = validDay ? restOfWeek(date) : [];
  const shift = `${slotName(slot).toLowerCase()} on ${validDay ? dateOnly(date) : 'that day'}`;
  const busy = assign.busy || remove.busy;
  const problems = {
    department: departmentId ? null : 'Choose a department',
    date: validDay ? null : 'Choose today or a later day',
    person: !person
      ? 'Choose who will work'
      : person === current?.membershipId && !repeat
        ? `${current.displayName} already has this shift`
        : null,
  };
  const nobody = people.settled && people.data?.length === 0;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean)) return;
    const saved = await assign.submit(
      '/api/v1/shifts/assignments',
      { departmentId, membershipId: person, dates: repeat ? week : [date], slot },
      parseAssignments
    );
    if (!saved) return;
    const name = people.data?.find((p) => p.membershipId === person)?.displayName ?? 'They';
    toast.success(
      repeat && week.length > 1
        ? `${name} assigned for ${week.length} days`
        : `${name} assigned to the ${shift}`
    );
    onSaved(date);
  };

  return (
    <Modal
      open
      placement="side"
      title="Assign a shift"
      description="They see it on their overview and can open the shift when they arrive."
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            tone="primary"
            busy={assign.busy}
            disabled={busy || !online}
          >
            Assign shift
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <SelectField
          label="Department"
          placeholder="Choose one"
          value={departmentId}
          onChange={(value) => {
            setDepartmentId(value);
            setPerson('');
          }}
          options={departments.map((d) => ({ value: d.departmentId, label: d.departmentName }))}
          error={checked ? problems.department : null}
        />
        <TextField
          label="Date"
          type="date"
          min={today}
          value={date}
          onChange={setDate}
          error={checked || date ? problems.date : null}
        />
        <SelectField
          label="Shift"
          value={slot}
          onChange={(value) => setSlot(value as ShiftSlot)}
          options={SHIFT_SLOTS.map((s) => ({
            value: s,
            label: `${slotName(s)}, ${slotHours(s)}`,
          }))}
        />
        {current && (
          <Notice
            title={`${current.displayName} has this shift`}
            action={
              <Button
                busy={remove.busy}
                disabled={busy || !online}
                onClick={async () => {
                  const done = await remove.submit(
                    `/api/v1/shifts/assignments/${current.id}`,
                    undefined,
                    () => true,
                    'DELETE'
                  );
                  if (!done) return;
                  toast.success(`${current.displayName} is off the ${shift}`);
                  onSaved(date);
                }}
              >
                Take off
              </Button>
            }
          >
            Assigning someone else replaces them.
          </Notice>
        )}
        <SelectField
          label="Person"
          placeholder="Choose who will work"
          value={person}
          onChange={setPerson}
          disabled={!departmentId || nobody}
          options={(people.data ?? []).map((p) => ({
            value: p.membershipId,
            label: p.displayName,
          }))}
          hint={
            nobody
              ? 'Nobody belongs to this department yet. The owner can add people to it.'
              : 'Only people who belong to this department are listed.'
          }
          error={people.error ?? (checked && !nobody ? problems.person : null)}
        />
        {week.length > 1 && (
          <CheckField
            label="Repeat every working day this week"
            hint={`Until ${dateOnly(week.at(-1)!)}`}
            checked={repeat}
            onChange={setRepeat}
          />
        )}
        {(assign.error ?? remove.error) && (
          <Notice tone="problem" title={(assign.error ?? remove.error)!} />
        )}
      </form>
    </Modal>
  );
}

type Line = HandoverRowDto['lines'][number];
const amountOf = (amount: string | null, line: Line) =>
  amount === null
    ? '–'
    : line.kind === 'CASH'
      ? formatMoney(amount, line.currency ?? undefined)
      : measure(amount, line.uom ?? '');

function HandoverDrawer({ row, onClose }: { row: HandoverRowDto; onClose: () => void }) {
  return (
    <Modal
      open
      placement="side"
      title={`${row.departmentName} handover`}
      description={whenExactly(row.sealedAt)}
      onClose={onClose}
    >
      <Facts
        items={[
          { label: 'Handed over by', value: row.handedOverByName },
          { label: 'Accepted by', value: row.acceptedByName ?? '–' },
          { label: 'Shift', value: `${whenExactly(row.openedAt)} to ${whenExactly(row.sealedAt)}` },
        ]}
      />
      <Section title="Count">
        <DataTable
          label="Count"
          rows={row.lines}
          rowKey={(line) => line.itemId ?? 'cash'}
          empty={{ title: 'Nothing was counted' }}
          columns={[
            { key: 'item', header: 'Item', phone: 'title', cell: (line) => line.label },
            {
              key: 'expected',
              header: 'Should be',
              numeric: true,
              phone: 'detail',
              phoneLabel: 'Should be',
              cell: (line) => amountOf(line.expected, line),
            },
            {
              key: 'counted',
              header: 'Counted',
              numeric: true,
              phone: 'value',
              cell: (line) =>
                line.variance !== null && scaled(line.variance) < 0n ? (
                  <Shortfall>{amountOf(line.counted, line)}</Shortfall>
                ) : (
                  amountOf(line.counted, line)
                ),
            },
          ]}
        />
      </Section>
      {row.explanation && (
        <Section title="Explanation">
          <p>{row.explanation}</p>
        </Section>
      )}
    </Modal>
  );
}

/** Closed shifts, newest first, each opening its count. */
export function HandoversTable({
  rows,
  error,
  onRetry,
  empty = {
    title: 'No handovers yet',
    text: 'Each one is kept here with both people’s counts.',
  },
}: {
  rows: readonly HandoverRowDto[] | null;
  error: string | null;
  onRetry: () => void;
  empty?: React.ComponentProps<typeof DataTable>['empty'];
}): React.ReactElement {
  const [open, setOpen] = useState<HandoverRowDto | null>(null);
  return (
    <>
      <DataTable
        label="Handovers"
        rows={rows}
        rowKey={(row) => row.shiftId}
        onOpen={setOpen}
        error={error}
        onRetry={onRetry}
        empty={empty}
        columns={[
          { key: 'when', header: 'When', phone: 'title', cell: (row) => whenExactly(row.sealedAt) },
          {
            key: 'department',
            header: 'Department',
            phone: 'detail',
            cell: (row) => row.departmentName,
          },
          { key: 'from', header: 'Handed over by', cell: (row) => row.handedOverByName },
          { key: 'to', header: 'Accepted by', cell: (row) => row.acceptedByName ?? '–' },
          {
            key: 'count',
            header: 'Count',
            numeric: true,
            phone: 'value',
            cell: (row) => {
              const { text, tone } = handoverResult(row);
              return <Status tone={tone}>{text}</Status>;
            },
          },
        ]}
      />
      {open && <HandoverDrawer row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The day after, as the copy button names it. */
export const dayAfter = (day: string, today: string): { date: string; name: string } => {
  const date = shiftDay(day, 1);
  return { date, name: day === today ? 'tomorrow' : dateOnly(date) };
};
