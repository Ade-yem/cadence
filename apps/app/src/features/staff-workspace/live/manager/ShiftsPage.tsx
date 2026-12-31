/** @file Shifts in every department: on duty now, the schedule, and past handovers. */
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { SHIFT_SLOTS, type DutyDto, type ShiftSlot } from '@repo/shared';
import { parseItem } from '@repo/ui/api/contracts';
import {
  Button,
  ButtonLink,
  DayField,
  EmptyMessage,
  FilterBar,
  Notice,
  PageHeader,
  PageTabs,
  Pager,
  Panel,
  Roster,
  SelectField,
} from '@repo/ui/kit';
import { parseAssignments, parseDuty, parseHandover } from '../../../api/operations';
import { DATE_OPTIONS, dayKey, fromDate, fromKey, isDayKey, longDay } from '../common';
import {
  can,
  useList,
  useOnline,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { ShiftPage as ReceptionShiftPage } from '../reception/ShiftPage';
import { StockShiftPage } from '../shift/StockShiftPage';
import { slotHours, slotName } from '../slots';
import { base } from './purchasing';
import { AssignDrawer, DutyTable, HandoversTable, dayAfter, useDuty, type Opening } from './shifts';

const PAGE_SIZE = 25;

function Schedule({
  context,
  duty,
  day,
  today,
  onDay,
  onAssign,
}: {
  context: LiveContext;
  duty: ReturnType<typeof useDuty>;
  day: string;
  today: string;
  onDay: (day: string) => void;
  onAssign: (opening: Opening) => void;
}) {
  const plan = useResource(
    context,
    `/api/v1/shifts/assignments?from=${day}&to=${day}`,
    parseAssignments
  );
  const copy = useSubmit(context);
  const online = useOnline();
  const assigns = can(context.session, 'staff:manage') && day >= today;
  const next = dayAfter(day, today);
  const failed = plan.error ?? duty.error;
  return (
    <>
      <div className="cd-day-bar">
        <DayField value={day} today={today} onChange={onDay} />
        <span>{day === today ? 'Today' : longDay(fromKey(day))}</span>
        {assigns && (
          <Button
            busy={copy.busy}
            disabled={!online || !plan.data?.length}
            onClick={async () => {
              const saved = await copy.submit(
                '/api/v1/shifts/assignments/copy',
                { from: day, to: next.date },
                parseAssignments
              );
              if (!saved) return;
              toast.success(`Copied to ${next.name}. Shifts already filled were kept.`);
              onDay(next.date);
            }}
          >
            Copy to {next.name}
          </Button>
        )}
      </div>
      {copy.error && <Notice tone="problem" title={copy.error} />}
      <Panel>
        {failed ? (
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the schedule"
              action={
                <Button
                  onClick={() => {
                    plan.reload();
                    duty.reload();
                  }}
                >
                  Try again
                </Button>
              }
            >
              {failed}
            </EmptyMessage>
          </div>
        ) : !plan.data || !duty.rows ? (
          <p role="status" className="cd-pad">
            Loading the schedule…
          </p>
        ) : (
          <Roster
            label="Schedule"
            rowHeading="Department"
            columns={SHIFT_SLOTS.map((slot) => ({
              key: slot,
              label: slotName(slot),
              detail: slotHours(slot),
            }))}
            rows={duty.rows.map((row) => ({
              id: row.departmentId,
              label: row.departmentName,
              people: Object.fromEntries(
                plan
                  .data!.filter((a) => a.departmentId === row.departmentId)
                  .map((a) => [a.slot, a.displayName])
              ),
            }))}
            onOpen={
              assigns
                ? (departmentId, slot) =>
                    onAssign({ departmentId, date: day, slot: slot as ShiftSlot })
                : undefined
            }
          />
        )}
      </Panel>
    </>
  );
}

function Handovers({
  context,
  departments,
}: {
  context: LiveContext;
  departments: readonly DutyDto[];
}) {
  const [departmentId, setDepartmentId] = useState('');
  const [date, setDate] = useState('');
  const [page, setPage] = usePageOf(`${departmentId}|${date}`);
  const list = usePagedList(context, '/api/v1/shifts/handovers', parseHandover, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ departmentId: departmentId || undefined, from: fromDate(date) }),
      [departmentId, date]
    ),
  });
  return (
    <Panel>
      <FilterBar>
        <SelectField
          label="Department"
          hideLabel
          value={departmentId}
          onChange={setDepartmentId}
          options={[
            { value: '', label: 'All departments' },
            ...departments.map((d) => ({ value: d.departmentId, label: d.departmentName })),
          ]}
        />
        <SelectField
          label="Date"
          hideLabel
          value={date}
          onChange={setDate}
          options={DATE_OPTIONS}
        />
      </FilterBar>
      <HandoversTable
        rows={list.rows}
        error={list.error}
        onRetry={list.reload}
        empty={
          departmentId || date
            ? {
                title: 'No handovers here',
                action: (
                  <Button
                    onClick={() => {
                      setDepartmentId('');
                      setDate('');
                    }}
                  >
                    Show every handover
                  </Button>
                ),
              }
            : undefined
        }
      />
      {list.pageInfo && (
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={list.pageInfo.totalRecords}
          onPage={setPage}
        />
      )}
    </Panel>
  );
}

export function LatestHandovers({ context }: { context: LiveContext }): React.ReactElement {
  const list = usePagedList(context, '/api/v1/shifts/handovers', parseHandover, { pageSize: 5 });
  return (
    <Panel
      title="Latest handovers"
      aside={<Link to={`${base(context)}/shifts?view=handovers`}>All handovers</Link>}
    >
      <HandoversTable rows={list.rows} error={list.error} onRetry={list.reload} />
    </Panel>
  );
}

export function ShiftsPage({ context }: { context: LiveContext }): React.ReactElement {
  const at = `${base(context)}/shifts`;
  const [params, setParams] = useAddress();
  const [today] = useState(() => dayKey(new Date()));
  const view = params.get('view');
  const asked = params.get('day');
  const day = isDayKey(asked) ? asked : today;
  const duty = useDuty(context);
  const [opening, setOpening] = useState<Partial<Opening> | null>(null);
  // Reads the schedule again after a change.
  const [saves, setSaves] = useState(0);
  const tabs = [
    { to: at, label: 'On duty now' },
    { to: `${at}?view=schedule`, label: 'Schedule' },
    { to: `${at}?view=handovers`, label: 'Handovers' },
  ];
  return (
    <>
      <PageHeader
        title="Shifts"
        description="Who is working in each department, and what they handed over."
        actions={
          <>
            <ButtonLink to={`${base(context)}/shift`}>My shift</ButtonLink>
            {can(context.session, 'staff:manage') && (
              <Button
                tone="primary"
                onClick={() => setOpening(view === 'schedule' && day >= today ? { date: day } : {})}
              >
                Assign a shift
              </Button>
            )}
          </>
        }
      />
      <PageTabs
        label="Shifts"
        items={tabs}
        current={view === 'schedule' || view === 'handovers' ? `${at}?view=${view}` : at}
      />
      {view === 'schedule' ? (
        <Schedule
          key={saves}
          context={context}
          duty={duty}
          day={day}
          today={today}
          onDay={(next) => setParams({ day: next === today ? null : next })}
          onAssign={setOpening}
        />
      ) : view === 'handovers' ? (
        <Handovers context={context} departments={duty.rows ?? []} />
      ) : (
        <>
          <Panel title={longDay(fromKey(today))}>
            <DutyTable context={context} duty={duty} onAssign={setOpening} />
          </Panel>
          <LatestHandovers context={context} />
        </>
      )}
      {opening && duty.rows && (
        <AssignDrawer
          context={context}
          departments={duty.rows}
          opening={opening}
          onClose={() => setOpening(null)}
          onSaved={() => {
            setOpening(null);
            setSaves((n) => n + 1);
            duty.reload();
          }}
        />
      )}
    </>
  );
}

/** Counting and accepting for a department whose lead has nobody to hand over to. */
export function AcceptHandoverPage({
  context,
  departmentId,
}: {
  context: LiveContext;
  departmentId: string;
}): React.ReactElement {
  const navigate = useNavigate();
  const at = `${base(context)}/shifts`;
  const back = { to: at, label: 'Shifts' };
  const duty = useResource(context, '/api/v1/shifts/on-duty', parseDuty);
  const row = duty.data?.find((d) => d.departmentId === departmentId);
  const dispatch = row?.departmentType === 'DISPATCH';
  const items = useList(
    context,
    '/api/v1/items',
    parseItem,
    Boolean(row) && row!.departmentType !== 'RECEPTION'
  );
  // The other department's page, without the right to open or hand over a shift there.
  const theirs = useMemo<LiveContext>(
    () => ({
      ...context,
      session: {
        ...context.session,
        departmentId,
        permissions: context.session.permissions.filter((p) => p !== 'shifts:open'),
      },
    }),
    [context, departmentId]
  );
  const title = row ? `${row.departmentName} handover` : 'Handover';
  const error = duty.error ?? items.error;
  if (error)
    return (
      <>
        <PageHeader title={title} back={back} />
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the handover"
              action={
                <Button
                  onClick={() => {
                    duty.reload();
                    items.reload();
                  }}
                >
                  Try again
                </Button>
              }
            >
              {error}
            </EmptyMessage>
          </div>
        </Panel>
      </>
    );
  if (!duty.data)
    return (
      <>
        <PageHeader title={title} back={back} />
        <p role="status">Loading the handover…</p>
      </>
    );
  if (row?.shift?.status !== 'AWAITING_INCOMING_SIGNOFF')
    return (
      <>
        <PageHeader title={title} back={back} />
        <Panel>
          <EmptyMessage title="There is nothing to accept">
            {row
              ? `${row.departmentName} has not handed over, or someone has already accepted it.`
              : 'This department does not run shifts.'}
          </EmptyMessage>
        </Panel>
      </>
    );
  const onDecided = () => void navigate(at);
  if (row.departmentType === 'RECEPTION')
    return <ReceptionShiftPage context={theirs} title={title} back={back} onDecided={onDecided} />;
  if (!items.rows)
    return (
      <>
        <PageHeader title={title} back={back} />
        <p role="status">Loading the handover…</p>
      </>
    );
  return (
    <StockShiftPage
      context={theirs}
      title={title}
      back={back}
      what={dispatch ? 'finished goods' : 'materials left'}
      blind={dispatch}
      items={items.rows}
      onDecided={onDecided}
    />
  );
}
