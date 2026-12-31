/**
 * @file Reception shift: open the drawer, see what it should hold, and hand it over to the next
 * lead, who counts it too. Every figure is the server's.
 */
import React, { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { getCurrencySymbol, type ShiftCashDto, type ShiftDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  Columns,
  DataTable,
  EmptyMessage,
  Facts,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  PageHeader,
  Panel,
  Status,
  TextAreaField,
} from '@repo/ui/kit';
import { formatMoney, isAmount } from '../../../api/decimal';
import { parseShift } from '../../../api/operations';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { CashOutDrawer, categoryName } from './CashOutDrawer';
import { parseMembership, useShift, whenExactly } from '../common';
import {
  cashDifference,
  differenceText,
  handoverPhase,
  handoverRole,
  submittedCount,
} from './model';

const plain = (amount: string) => amount.replace(/\.?0+$/, '') || '0';
const NOT_A_COUNT = 'Enter the cash you counted, without commas';

const parseMaybeShift = (value: unknown) => (value ? parseShift(value) : null);

function Difference({
  value,
  format,
}: {
  value: string | null;
  format: (amount: string) => string;
}) {
  if (value === null) return <>–</>;
  const none = value === '0.0000';
  return <Status tone={none ? 'done' : 'problem'}>{differenceText(value, format)}</Status>;
}

function OpenShift({
  context,
  symbol,
  onOpened,
}: {
  context: LiveContext;
  symbol: string;
  onOpened: () => void;
}) {
  const { session } = context;
  const { data: last, settled } = useResource(
    context,
    `/api/v1/shifts/previous?departmentId=${session.departmentId}`,
    parseMaybeShift
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const carried = last ? submittedCount(last) : null;
  const value = typed ?? (carried === null ? '' : plain(carried));
  const valid = isAmount(value.trim(), { allowZero: true });
  const signedBy = (role: 'OUTGOING' | 'INCOMING') =>
    [...(last?.signatures ?? [])].reverse().find((s) => s.role === role)?.signedByName;

  const open = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valid) return;
    const opened = await submit(
      '/api/v1/shifts/open',
      { departmentId: session.departmentId, counts: [{ kind: 'CASH', counted: value.trim() }] },
      parseShift
    );
    if (!opened) return;
    toast.success('Shift opened');
    onOpened();
  };

  return (
    <>
      <PageHeader
        title="Shift"
        description={
          last?.sealedAt
            ? `${signedBy('OUTGOING') ?? last.openedByName}’s shift closed ${whenExactly(last.sealedAt)}${signedBy('INCOMING') ? ` and was accepted by ${signedBy('INCOMING')}` : ''}.`
            : 'No shift is open.'
        }
      />
      <Panel title="Open a shift" padded>
        {!can(session, 'shifts:open') ? (
          <p>You can’t open a shift. Ask the shift lead.</p>
        ) : (
          <form className="cd-form is-narrow" onSubmit={open} noValidate aria-label="Open a shift">
            <MoneyField
              label="Cash in the drawer now"
              symbol={symbol}
              value={value}
              onChange={setTyped}
              hint={
                carried !== null
                  ? 'Carried over from the last count. Check it before you open.'
                  : 'Count the float before your first sale.'
              }
              error={checked && !valid ? NOT_A_COUNT : null}
            />
            {error && <Notice tone="problem" title={error} />}
            <Button type="submit" tone="primary" busy={busy} disabled={!online || !settled}>
              Open shift
            </Button>
          </form>
        )}
      </Panel>
    </>
  );
}

/** The outgoing lead counts the drawer and explains any difference. */
function CountForm({
  context,
  shift,
  cash,
  onDone,
}: {
  context: LiveContext;
  shift: ShiftDto;
  cash: ShiftCashDto;
  onDone: () => void;
}) {
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  const money = (amount: string) => formatMoney(amount, cash.currency);
  const value = count.trim();
  const valid = isAmount(value, { allowZero: true });
  const difference = valid ? cashDifference(value, cash.expected) : null;
  // A sale recorded meanwhile can change what the server expects.
  const moved = errorCode === 'SHIFT_VARIANCE_REASON_REQUIRED';
  const explain = moved || (difference !== null && difference !== '0.0000');
  useEffect(() => {
    if (moved) onDone();
    // Reads the new figures once per refusal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);

  const handOver = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valid || (explain && !note.trim())) return;
    const saved = await submit(
      `/api/v1/shifts/${shift.id}/draft-handover`,
      {
        expectedVersion: shift.version,
        counts: [{ kind: 'CASH', counted: value }],
        ...(note.trim() ? { explanation: note.trim() } : {}),
      },
      parseShift
    );
    if (!saved) return;
    toast.success('Handed over. The next lead counts it now.');
    onDone();
  };

  return (
    <form className="cd-form" onSubmit={handOver} noValidate aria-label="Count and hand over">
      <MoneyField
        label="Cash you counted"
        symbol={getCurrencySymbol(cash.currency)}
        value={count}
        onChange={setCount}
        error={checked && !valid ? NOT_A_COUNT : null}
      />
      <Facts
        items={[
          { label: 'Should be', value: money(cash.expected) },
          {
            label: 'Difference',
            value: <Difference value={difference} format={money} />,
            total: true,
          },
        ]}
      />
      {explain && (
        <TextAreaField
          label="What happened?"
          value={note}
          maxLength={500}
          onChange={setNote}
          error={checked && !note.trim() ? 'Explain the difference before you hand over' : null}
        />
      )}
      {error && !moved && <Notice tone="problem" title={error} />}
      <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
        Hand over
      </Button>
    </form>
  );
}

/** The incoming lead counts the same drawer, then accepts it or reports a problem. */
function AcceptForm({
  context,
  shift,
  submitted,
  from,
  currency,
  onDone,
  nextStarts,
}: {
  context: LiveContext;
  shift: ShiftDto;
  submitted: string;
  from: string;
  currency: string;
  onDone: () => void;
  /** Whoever accepts is the next lead. */
  nextStarts: boolean;
}) {
  const reportId = useId();
  const [count, setCount] = useState('');
  const [checked, setChecked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [report, setReport] = useState('');
  const [reportChecked, setReportChecked] = useState(false);
  const accept = useSubmit(context);
  const dispute = useSubmit(context);
  const online = useOnline();
  const value = count.trim();
  const valid = isAmount(value, { allowZero: true });
  const matches = valid && cashDifference(value, submitted) === '0.0000';
  const path = `/api/v1/shifts/${shift.id}/co-sign`;

  return (
    <>
      <form
        className="cd-form"
        noValidate
        aria-label="Accept the drawer"
        onSubmit={async (event) => {
          event.preventDefault();
          setChecked(true);
          if (!matches) return;
          const closed = await accept.submit(
            path,
            { decision: 'CO_SIGNED', cashCounted: value, expectedVersion: shift.version },
            parseShift
          );
          if (!closed) return;
          toast.success(
            nextStarts
              ? 'Handover accepted. Open your shift to start selling.'
              : 'Handover accepted. The shift is closed.'
          );
          onDone();
        }}
      >
        <MoneyField
          label="Cash you counted"
          symbol={getCurrencySymbol(currency)}
          value={count}
          onChange={setCount}
          hint={`Count the drawer yourself. Your count must match ${from}’s to accept.`}
          error={
            !checked
              ? null
              : !valid
                ? NOT_A_COUNT
                : matches
                  ? null
                  : 'This does not match. Count again, or report a problem.'
          }
        />
        {accept.error && <Notice tone="problem" title={accept.error} />}
        <Button type="submit" tone="primary" wide busy={accept.busy} disabled={!online}>
          Accept and close shift
        </Button>
        <Button wide onClick={() => setReporting(true)} disabled={accept.busy}>
          Report a problem
        </Button>
      </form>
      {reporting && (
        <Modal
          open
          size="sm"
          title="Report a problem"
          description={`The drawer goes back to ${from} to check. The shift stays open.`}
          busy={dispute.busy}
          onClose={() => setReporting(false)}
          footer={
            <ModalFooter>
              <Button onClick={() => setReporting(false)} disabled={dispute.busy}>
                Cancel
              </Button>
              <Button type="submit" form={reportId} tone="primary" busy={dispute.busy}>
                Send back
              </Button>
            </ModalFooter>
          }
        >
          <form
            id={reportId}
            className="cd-form"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              setReportChecked(true);
              if (!report.trim()) return;
              const returned = await dispute.submit(
                path,
                {
                  decision: 'DISPUTED',
                  comment: report.trim(),
                  expectedVersion: shift.version,
                },
                parseShift
              );
              if (!returned) return;
              toast.success(`Sent back to ${from}`);
              onDone();
            }}
          >
            <TextAreaField
              label="What is wrong?"
              value={report}
              maxLength={500}
              onChange={setReport}
              error={reportChecked && !report.trim() ? 'Say what is wrong' : null}
            />
            {dispute.error && <Notice tone="problem" title={dispute.error} />}
          </form>
        </Modal>
      )}
    </>
  );
}

const outflowStatus = (row: ShiftCashDto['outflows'][number]): React.ReactElement => {
  if (row.amount.startsWith('-')) return <Status>Put back</Status>;
  if (row.awaitingReceipt) return <Status tone="waiting">Not confirmed yet</Status>;
  switch (row.status) {
    case 'PENDING_APPROVAL':
      return <Status tone="waiting">Waiting for approval</Status>;
    case 'REJECTED':
      return <Status tone="problem">Rejected</Status>;
    case 'REVERSED':
      return <Status>Reversed</Status>;
    default:
      return <Status tone="done">{row.kind === 'HANDOVER' ? 'Given' : 'Approved'}</Status>;
  }
};

export function ShiftPage({
  context,
  currency = 'NGN',
  title = 'Shift',
  back,
  onDecided,
}: {
  context: LiveContext;
  /** The business currency, from the priced catalogue, used before a shift is open. */
  currency?: string;
  title?: string;
  back?: { to: string; label: string };
  /** A manager accepting or returning the handover for a department with one lead. */
  onDecided?: () => void;
}): React.ReactElement {
  const { session } = context;
  const heading = { title, back };
  const { shift, cash, settled, error, reload } = useShift(context, { drawer: true });
  const membership = useResource(context, '/api/v1/me', parseMembership);
  const [takingOut, setTakingOut] = useState(false);

  if (error)
    return (
      <>
        <PageHeader {...heading} />
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the shift"
              action={<Button onClick={reload}>Try again</Button>}
            >
              {error}
            </EmptyMessage>
          </div>
        </Panel>
      </>
    );
  if (shift && !can(session, 'expenses:create'))
    return (
      <>
        <PageHeader
          {...heading}
          description={`Opened by ${shift.openedByName}, ${whenExactly(shift.openedAt)}`}
        />
        <Panel>
          <EmptyMessage title="You can’t see the drawer">
            Ask the owner for permission to record cash if you should hand over this shift.
          </EmptyMessage>
        </Panel>
      </>
    );
  if (!settled || (shift && (!cash || !membership.settled)))
    return (
      <>
        <PageHeader {...heading} />
        <p role="status">Loading the shift…</p>
      </>
    );
  if (!shift || !cash)
    return <OpenShift context={context} symbol={getCurrencySymbol(currency)} onOpened={reload} />;

  const money = (amount: string) => formatMoney(amount, cash.currency);
  const phase = handoverPhase(shift);
  const role = handoverRole(shift, session.displayName, membership.data);
  const counting = phase === 'open' || phase === 'needs-review';
  const lastBy = (kind: 'OUTGOING' | 'INCOMING') =>
    [...shift.signatures].reverse().find((s) => s.role === kind);
  const outgoing = lastBy('OUTGOING');
  const from = outgoing?.signedByName ?? shift.openedByName;
  const submitted = counting ? null : submittedCount(shift);
  const incoming = !counting && role === 'incoming' && can(session, 'shifts:seal');
  const disputed = lastBy('INCOMING');

  return (
    <>
      <PageHeader
        {...heading}
        description={
          incoming
            ? `${from} is handing over to you, ${session.displayName}.`
            : `Opened by ${shift.openedByName}, ${whenExactly(shift.openedAt)}`
        }
        actions={
          counting &&
          can(session, 'expenses:create') && (
            <Button onClick={() => setTakingOut(true)}>Record cash taken out</Button>
          )
        }
      />
      {!counting && !incoming && (
        <Notice tone="waiting" title="Waiting for the next lead to count and accept">
          {role === 'outgoing'
            ? 'Your shift stays open until they do.'
            : `${from}’s shift stays open until they do.`}
        </Notice>
      )}
      {phase === 'needs-review' && (
        <Notice
          tone="problem"
          title={`${disputed?.signedByName ?? 'The next lead'} reported a problem with the drawer`}
        >
          {disputed?.comment && <p>“{disputed.comment}”</p>}
          Count it again, then hand over.
        </Notice>
      )}
      <BalanceLine
        parts={[
          { label: 'Opening float', value: money(cash.openingFloat) },
          { label: 'Cash sales', value: money(cash.sales), sign: '+' },
          { label: 'Cash repayments', value: money(cash.repayments), sign: '+' },
          ...(cash.otherIncome === '0.0000'
            ? []
            : [{ label: 'Other cash in', value: money(cash.otherIncome), sign: '+' as const }]),
          { label: 'Cash paid out', value: money(cash.paidOut), sign: '−' },
          {
            label: 'Should be in the drawer',
            value: money(cash.expected),
            sign: '=',
            kind: 'total',
          },
        ]}
      />
      <Columns>
        <div>
          <Panel title="Also recorded this shift" padded>
            <Facts
              items={[
                { label: 'Bank transfers', value: money(cash.transfers) },
                { label: 'Sold on credit', value: money(cash.onCredit) },
                { label: 'Orders still unpaid', value: money(cash.unpaidOrders) },
                ...(cash.awaitingApproval !== '0.0000'
                  ? [
                      {
                        label: 'Spending waiting for approval, still counted in the drawer',
                        value: money(cash.awaitingApproval),
                      },
                    ]
                  : []),
              ]}
            />
          </Panel>
          <Panel title="Cash paid out">
            <DataTable
              label="Cash paid out"
              rows={cash.outflows}
              rowKey={(row) => row.id}
              empty={{ title: 'No cash has left the drawer' }}
              columns={[
                {
                  key: 'reason',
                  header: 'Reason',
                  phone: 'title',
                  cell: (row) => (
                    <>
                      {row.reason}
                      {row.payee && (
                        <small>
                          {row.kind === 'HANDOVER' ? 'Given to' : 'Paid to'} {row.payee}
                        </small>
                      )}
                    </>
                  ),
                },
                {
                  key: 'category',
                  header: 'Category',
                  phone: 'detail',
                  cell: (row) =>
                    `${row.kind === 'HANDOVER' ? 'Handed over' : categoryName(row.category)}, ${whenExactly(row.createdAt)}`,
                },
                { key: 'status', header: 'Status', phone: 'status', cell: outflowStatus },
                {
                  key: 'amount',
                  header: 'Amount',
                  numeric: true,
                  phone: 'value',
                  cell: (row) => money(row.amount),
                },
              ]}
            />
          </Panel>
        </div>
        <Panel title={counting ? 'Count and hand over' : 'Your count'} padded>
          {counting ? (
            can(session, 'shifts:open') ? (
              <CountForm context={context} shift={shift} cash={cash} onDone={reload} />
            ) : (
              <p>You can’t hand over this shift.</p>
            )
          ) : (
            <>
              <Facts
                items={[
                  {
                    label: role === 'outgoing' ? 'You counted' : `${from} counted`,
                    value: submitted === null ? '–' : money(submitted),
                  },
                  {
                    label: 'Difference',
                    value: (
                      <Difference
                        value={submitted && cashDifference(submitted, cash.expected)}
                        format={money}
                      />
                    ),
                  },
                  ...(outgoing?.comment ? [{ label: 'Explanation', value: outgoing.comment }] : []),
                ]}
              />
              {incoming && submitted !== null && (
                <AcceptForm
                  context={context}
                  shift={shift}
                  submitted={submitted}
                  from={from}
                  currency={cash.currency}
                  onDone={onDecided ?? reload}
                  nextStarts={!onDecided}
                />
              )}
            </>
          )}
        </Panel>
      </Columns>
      {takingOut && (
        <CashOutDrawer
          context={context}
          cash={cash}
          onClose={() => setTakingOut(false)}
          onSaved={() => {
            setTakingOut(false);
            reload();
          }}
        />
      )}
    </>
  );
}
