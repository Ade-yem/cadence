/**
 * @file The shift page for a department that counts stock: check everything and start, count and
 * hand over, and accept what the last lead counted. Every "should be" figure is the server's.
 */
import React, { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_CURRENCY,
  getCurrencySymbol,
  type ShiftDto,
  type ShiftReconciliationDto,
} from '@repo/shared';
import {
  Button,
  Columns,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  LineCell,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  PageHeader,
  Panel,
  Shortfall,
  TextAreaField,
  TextField,
} from '@repo/ui/kit';
import { formatMoney, isAmount, isQuantity, scaled, unscaled } from '../../../api/decimal';
import { parseReconciliation, parseShift } from '../../../api/operations';
import { measure, parseMembership, unitOf, useShift, whenExactly } from '../common';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { slotHours, slotName, useMySlot } from '../slots';
import { differenceText, handoverPhase, handoverRole } from '../reception/model';

export interface StockItem {
  id: string;
  name: string;
  uom: string;
  /** Set for cash, which is counted beside the stock. */
  currency?: string | null;
}
/** The cash a manager holds, as one more thing to count. */
export const cashOnHand = (currency: string): StockItem => ({
  id: 'cash',
  name: 'Cash on hand',
  uom: 'CASH',
  currency,
});
const isCash = (item: Pick<StockItem, 'uom'>) => item.uom === 'CASH';
const show = (amount: string, item: Pick<StockItem, 'uom' | 'currency'>) =>
  isCash(item) ? formatMoney(amount, item.currency ?? undefined) : measure(amount, item.uom);
type Counts = Record<string, string>;
/** By name, with cash last. */
const byName = (a: StockItem, b: StockItem) =>
  Number(isCash(a)) - Number(isCash(b)) || a.name.localeCompare(b.name);

const parseMaybeShift = (value: unknown) => (value ? parseShift(value) : null);
const lastSignature = (shift: ShiftDto, role: 'OUTGOING' | 'INCOMING') =>
  [...shift.signatures].reverse().find((s) => s.role === role);
const lastCount = (shift: ShiftDto, itemId: string) =>
  [...shift.counts].reverse().find((c) => c.phase === 'CLOSING' && (c.itemId ?? 'cash') === itemId)
    ?.counted ?? null;

const isCount = (value: string, uom: string) =>
  uom === 'CASH'
    ? isAmount(value.trim(), { allowZero: true })
    : isQuantity(value.trim(), uom, { allowZero: true });
const countError = (value: string, uom: string) =>
  isCount(value, uom)
    ? null
    : uom === 'EACH'
      ? 'Enter a whole number, or 0'
      : uom === 'CASH'
        ? 'Enter the cash you counted, without commas, or 0'
        : 'Enter what you counted, or 0';
const asCounts = (items: readonly StockItem[], counts: Counts) =>
  items.map((item) => ({
    ...(isCash(item) ? { kind: 'CASH' as const } : { kind: 'ITEM' as const, itemId: item.id }),
    counted: (counts[item.id] ?? '').trim(),
  }));

function CountField({
  item,
  counts,
  onChange,
  error,
}: {
  item: StockItem;
  counts: Counts;
  onChange: (counts: Counts) => void;
  error: string | null;
}) {
  if (isCash(item))
    return (
      <MoneyField
        label={`${item.name} counted`}
        hideLabel
        placeholder="Count"
        symbol={getCurrencySymbol(item.currency ?? DEFAULT_CURRENCY)}
        value={counts[item.id] ?? ''}
        onChange={(value) => onChange({ ...counts, [item.id]: value })}
        error={error}
      />
    );
  return (
    <TextField
      label={`${item.name} counted`}
      hideLabel
      inputMode="decimal"
      autoComplete="off"
      placeholder="Count"
      unit={unitOf(item.uom)}
      value={counts[item.id] ?? ''}
      onChange={(value) => onChange({ ...counts, [item.id]: value })}
      error={error}
    />
  );
}

function Difference({ value, item }: { value: string | null; item: StockItem }) {
  if (value === null) return null;
  const text = differenceText(value, (amount) => show(amount, item));
  return value.startsWith('-') ? <Shortfall>{text}</Shortfall> : <>{text}</>;
}

interface ExpectedItem extends StockItem {
  expected: string;
  submitted: string;
  variance: string;
}
const differs = (item: ExpectedItem) => scaled(item.variance) !== 0n;
const explainLabel = (off: readonly StockItem[]) =>
  off.length === 1
    ? `What happened to the ${isCash(off[0]!) ? 'cash' : off[0]!.name}?`
    : 'What happened to the stock?';

/** Every item with what should be there, what was counted and the difference. */
function CountLines({
  items,
  heading,
  counts,
  onChange,
  errorOf,
}: {
  items: readonly ExpectedItem[];
  heading: string;
  /** Left out once the count is in: the submitted figures show instead. */
  counts?: Counts;
  onChange?: (counts: Counts) => void;
  errorOf?: (item: ExpectedItem) => string | null;
}) {
  return (
    <FormLines
      layout="count"
      headings={[
        { label: 'Item' },
        { label: 'Should be', numeric: true },
        { label: heading },
        { label: 'Difference', numeric: true },
      ]}
    >
      {items.map((item) => {
        const typed = counts?.[item.id] ?? '';
        const variance = !counts
          ? item.variance
          : isCount(typed, item.uom)
            ? unscaled(scaled(typed.trim()) - scaled(item.expected))
            : null;
        return (
          <FormLine key={item.id}>
            <strong>{item.name}</strong>
            <LineCell heading="Should be" figure numeric>
              {show(item.expected, item)}
            </LineCell>
            <LineCell heading={heading} figure={!counts}>
              {counts && onChange ? (
                <CountField
                  item={item}
                  counts={counts}
                  onChange={onChange}
                  error={errorOf?.(item) ?? null}
                />
              ) : (
                show(item.submitted, item)
              )}
            </LineCell>
            <LineCell heading="Difference" figure numeric>
              {variance === null ? '–' : <Difference value={variance} item={item} />}
            </LineCell>
          </FormLine>
        );
      })}
    </FormLines>
  );
}

interface Heading {
  title: string;
  back?: { to: string; label: string };
}

function StartShift({
  context,
  heading,
  what,
  blind,
  items,
  onStarted,
}: {
  context: LiveContext;
  heading: Heading;
  what: string;
  blind: boolean;
  items: readonly StockItem[];
  onStarted: () => void;
}) {
  const { session } = context;
  const {
    data: last,
    settled,
    error: lastError,
  } = useResource(
    context,
    `/api/v1/shifts/previous?departmentId=${session.departmentId}`,
    parseMaybeShift
  );
  const [counts, setCounts] = useState<Counts>({});
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const slot = useMySlot(context);
  const outgoing = last && lastSignature(last, 'OUTGOING');
  const acceptedBy = last && lastSignature(last, 'INCOMING')?.signedByName;

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (items.some((item) => !isCount(counts[item.id] ?? '', item.uom))) return;
    const opened = await submit(
      '/api/v1/shifts/open',
      { departmentId: session.departmentId, counts: asCounts(items, counts) },
      parseShift
    );
    if (!opened) return;
    toast.success('Shift started');
    onStarted();
  };

  return (
    <>
      <PageHeader
        {...heading}
        description={
          slot ? `You are assigned to this ${slotName(slot).toLowerCase()}.` : 'No shift is open.'
        }
      />
      {!can(session, 'shifts:open') ? (
        <Panel>
          <EmptyMessage title="You can’t start a shift">Ask the shift lead.</EmptyMessage>
        </Panel>
      ) : items.length === 0 ? (
        <Panel>
          <EmptyMessage title="There is nothing to count yet">
            Ask your manager to add what you use to the catalogue. You can start a shift then.
          </EmptyMessage>
        </Panel>
      ) : (
        <form onSubmit={start} noValidate aria-label="Start your shift">
          <Columns>
            <Panel title={`Check the ${what}`}>
              <FormLines layout="check">
                {items.map((item) => {
                  const before = !blind && last && lastCount(last, item.id);
                  return (
                    <FormLine key={item.id}>
                      <strong>
                        {item.name}
                        {before && <small>{show(before, item)} at last count</small>}
                      </strong>
                      <CountField
                        item={item}
                        counts={counts}
                        onChange={setCounts}
                        error={checked ? countError(counts[item.id] ?? '', item.uom) : null}
                      />
                    </FormLine>
                  );
                })}
              </FormLines>
            </Panel>
            <Panel title="Start your shift" padded>
              <div className="cd-form">
                {(slot || last?.sealedAt) && (
                  <Facts
                    items={[
                      ...(slot
                        ? [{ label: 'Shift', value: `${slotName(slot)}, ${slotHours(slot)}` }]
                        : []),
                      ...(last?.sealedAt
                        ? [
                            {
                              label: 'Last lead',
                              value: outgoing?.signedByName ?? last.openedByName,
                            },
                            { label: 'Closed', value: whenExactly(last.sealedAt) },
                          ]
                        : []),
                      ...(acceptedBy ? [{ label: 'Accepted by', value: acceptedBy }] : []),
                      ...(outgoing?.comment
                        ? [{ label: 'Explanation', value: outgoing.comment }]
                        : []),
                    ]}
                  />
                )}
                {lastError && (
                  <Notice tone="waiting" title="Couldn’t load the last count">
                    You can still count and start.
                  </Notice>
                )}
                <p className="cd-hint">Anything recorded from now on is under your name.</p>
                {error && <Notice tone="problem" title={error} />}
                <Button
                  type="submit"
                  tone="primary"
                  wide
                  busy={busy}
                  disabled={!online || !settled}
                >
                  Start shift
                </Button>
              </div>
            </Panel>
          </Columns>
        </form>
      )}
    </>
  );
}

/** The outgoing lead counts everything and explains any difference. */
function HandOver({
  context,
  what,
  shift,
  items,
  summary,
  onDone,
}: {
  context: LiveContext;
  what: string;
  shift: ShiftDto;
  items: readonly ExpectedItem[];
  summary: React.ReactNode;
  onDone: () => void;
}) {
  const [counts, setCounts] = useState<Counts>({});
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  // Something recorded meanwhile can change what the server expects.
  const moved = errorCode === 'SHIFT_VARIANCE_REASON_REQUIRED';
  const off = items.filter((item) => {
    const value = counts[item.id] ?? '';
    return isCount(value, item.uom) && scaled(value.trim()) !== scaled(item.expected);
  });
  const explain = moved || off.length > 0;
  const missing = items.some((item) => !isCount(counts[item.id] ?? '', item.uom));
  useEffect(() => {
    if (moved) onDone();
    // Reads the new figures once per refusal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);

  const handOver = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (missing || (explain && !note.trim())) return;
    const saved = await submit(
      `/api/v1/shifts/${shift.id}/draft-handover`,
      {
        expectedVersion: shift.version,
        counts: asCounts(items, counts),
        ...(explain ? { explanation: note.trim() } : {}),
      },
      parseShift
    );
    if (!saved) return;
    toast.success('Handed over. The next lead counts it now.');
    onDone();
  };

  return (
    <form onSubmit={handOver} noValidate aria-label="Count and hand over">
      <Columns>
        <Panel title={`Count the ${what}`}>
          <CountLines
            items={items}
            heading="Counted"
            counts={counts}
            onChange={setCounts}
            errorOf={(item) => (checked ? countError(counts[item.id] ?? '', item.uom) : null)}
          />
        </Panel>
        <div>
          {summary}
          <Panel title="Hand over" padded>
            <div className="cd-form">
              {explain ? (
                <TextAreaField
                  label={explainLabel(off)}
                  maxLength={500}
                  value={note}
                  onChange={setNote}
                  error={
                    (checked || moved) && !note.trim()
                      ? 'Explain the difference before you hand over'
                      : null
                  }
                />
              ) : (
                <p className="cd-hint">The next lead counts too, then accepts.</p>
              )}
              {checked && missing && (
                <Notice tone="problem" title="Count every item before you hand over" />
              )}
              {error && !moved && <Notice tone="problem" title={error} />}
              <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                Hand over
              </Button>
            </div>
          </Panel>
        </div>
      </Columns>
    </form>
  );
}

/** Dispatch counts without a figure to aim at. Saving locks the count and shows the result. */
function BlindCount({
  context,
  what,
  shift,
  items,
  summary,
  onDone,
}: {
  context: LiveContext;
  what: string;
  shift: ShiftDto;
  items: readonly StockItem[];
  summary: React.ReactNode;
  onDone: () => void;
}) {
  const [counts, setCounts] = useState<Counts>({});
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const missing = items.some((item) => !isCount(counts[item.id] ?? '', item.uom));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (missing) return;
    const saved = await submit(
      `/api/v1/shifts/${shift.id}/count`,
      { expectedVersion: shift.version, counts: asCounts(items, counts) },
      parseShift
    );
    if (!saved) return;
    toast.success('Count saved');
    onDone();
  };

  return (
    <form onSubmit={save} noValidate aria-label="Count for handover">
      <Columns>
        <Panel title={`Count the ${what}`}>
          <FormLines layout="check" headings={[{ label: 'Item' }, { label: 'Counted' }]}>
            {items.map((item) => (
              <FormLine key={item.id}>
                <strong>{item.name}</strong>
                <CountField
                  item={item}
                  counts={counts}
                  onChange={setCounts}
                  error={checked ? countError(counts[item.id] ?? '', item.uom) : null}
                />
              </FormLine>
            ))}
          </FormLines>
        </Panel>
        <div>
          {summary}
          <Panel title="Hand over" padded>
            <div className="cd-form">
              <p className="cd-hint">
                Expected figures stay hidden until you save your count. You can’t change it after
                that.
              </p>
              {checked && missing && (
                <Notice tone="problem" title="Count every item before you save" />
              )}
              {error && <Notice tone="problem" title={error} />}
              <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                Save count
              </Button>
            </div>
          </Panel>
        </div>
      </Columns>
    </form>
  );
}

/** After a blind count is saved: what it came to, an explanation if it is off, and the handover. */
function HandOverSaved({
  context,
  what,
  shift,
  items,
  summary,
  onDone,
}: {
  context: LiveContext;
  what: string;
  shift: ShiftDto;
  items: readonly ExpectedItem[];
  summary: React.ReactNode;
  onDone: () => void;
}) {
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const off = items.filter(differs);

  const handOver = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (off.length && !note.trim()) return;
    const saved = await submit(
      `/api/v1/shifts/${shift.id}/draft-handover`,
      { expectedVersion: shift.version, ...(off.length ? { explanation: note.trim() } : {}) },
      parseShift
    );
    if (!saved) return;
    toast.success('Handed over. The next lead counts it now.');
    onDone();
  };

  return (
    <form onSubmit={handOver} noValidate aria-label="Hand over the count">
      <Columns>
        <Panel title={`Count of the ${what}`}>
          <CountLines items={items} heading="Counted" />
        </Panel>
        <div>
          {summary}
          <Panel title="Hand over" padded>
            <div className="cd-form">
              {off.length ? (
                <TextAreaField
                  label={explainLabel(off)}
                  maxLength={500}
                  value={note}
                  onChange={setNote}
                  error={
                    checked && !note.trim() ? 'Explain the difference before you hand over' : null
                  }
                />
              ) : (
                <p className="cd-hint">
                  Everything matches. The next lead counts too, then accepts.
                </p>
              )}
              {error && <Notice tone="problem" title={error} />}
              <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                Hand over
              </Button>
            </div>
          </Panel>
        </div>
      </Columns>
    </form>
  );
}

/** What the outgoing lead found, for whoever is waiting or accepting. */
const found = (items: readonly ExpectedItem[], comment: string | null | undefined) => [
  {
    label: 'Difference',
    value: items.some(differs) ? (
      <>
        {items.filter(differs).map((item) => (
          <div key={item.id}>
            {item.name}: <Difference value={item.variance} item={item} />
          </div>
        ))}
      </>
    ) : (
      'None'
    ),
  },
  ...(comment ? [{ label: 'Explanation', value: comment }] : []),
];

/** The incoming lead counts the same stock, then accepts it and starts, or sends it back. */
function Accept({
  context,
  what,
  shift,
  items,
  from,
  comment,
  summary,
  onDone,
}: {
  context: LiveContext;
  what: string;
  shift: ShiftDto;
  items: readonly ExpectedItem[];
  from: string;
  comment: string | null | undefined;
  summary: React.ReactNode;
  onDone: () => void;
}) {
  const reportId = useId();
  const { session } = context;
  const [counts, setCounts] = useState<Counts>({});
  const [checked, setChecked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [report, setReport] = useState('');
  const [reportChecked, setReportChecked] = useState(false);
  const accept = useSubmit(context);
  const start = useSubmit(context);
  const dispute = useSubmit(context);
  const online = useOnline();
  const canStart = can(session, 'shifts:open');
  const path = `/api/v1/shifts/${shift.id}/co-sign`;
  const problem = (item: ExpectedItem) => {
    const value = counts[item.id] ?? '';
    return (
      countError(value, item.uom) ??
      (scaled(value.trim()) === scaled(item.submitted)
        ? null
        : `Not what ${from} counted. Count again.`)
    );
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (items.some(problem)) return;
    const mine = asCounts(items, counts);
    const cash = mine.find((count) => count.kind === 'CASH');
    const closed = await accept.submit(
      path,
      {
        decision: 'CO_SIGNED',
        counts: mine.filter((count) => count.kind === 'ITEM'),
        ...(cash ? { cashCounted: cash.counted } : {}),
        expectedVersion: shift.version,
      },
      parseShift
    );
    if (!closed) return;
    // The next shift starts from the count that was just agreed.
    const started =
      canStart &&
      (await start.submit(
        '/api/v1/shifts/open',
        { departmentId: session.departmentId, counts: mine },
        parseShift
      ));
    if (started) toast.success('Handover accepted. Your shift has started.');
    else if (canStart)
      toast.warning('Handover accepted, but your shift did not start. Start it here.');
    else toast.success('Handover accepted. The shift is closed.');
    onDone();
  };

  return (
    <>
      <form onSubmit={save} noValidate aria-label="Accept the handover">
        <Columns>
          <Panel title={`Count the ${what}`}>
            <CountLines
              items={items}
              heading="Your count"
              counts={counts}
              onChange={setCounts}
              errorOf={(item) => (checked ? problem(item) : null)}
            />
          </Panel>
          <div>
            {summary}
            <Panel title="Accept" padded>
              <div className="cd-form">
                <Facts items={found(items, comment)} />
                {accept.error && <Notice tone="problem" title={accept.error} />}
                <Button
                  type="submit"
                  tone="primary"
                  wide
                  busy={accept.busy || start.busy}
                  disabled={!online}
                >
                  {canStart ? 'Accept and start my shift' : 'Accept'}
                </Button>
                <Button wide onClick={() => setReporting(true)} disabled={accept.busy}>
                  My count is different
                </Button>
              </div>
            </Panel>
          </div>
        </Columns>
      </form>
      {reporting && (
        <Modal
          open
          size="sm"
          title="My count is different"
          description={`This goes back to ${from} to count again. The shift stays open.`}
          busy={dispute.busy}
          onClose={() => setReporting(false)}
          footer={
            <ModalFooter>
              <Button onClick={() => setReporting(false)} disabled={dispute.busy}>
                Cancel
              </Button>
              <Button
                type="submit"
                form={reportId}
                tone="primary"
                busy={dispute.busy}
                disabled={!online}
              >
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
              label="What did you count?"
              placeholder="For example: 338 kg of flour, not 340 kg"
              value={report}
              maxLength={500}
              onChange={setReport}
              error={reportChecked && !report.trim() ? 'Say what you counted' : null}
            />
            {dispute.error && <Notice tone="problem" title={dispute.error} />}
          </form>
        </Modal>
      )}
    </>
  );
}

/** Joins the server's figures to the names and units of the items. */
const withNames = (
  reconciliation: ShiftReconciliationDto,
  items: readonly StockItem[]
): ExpectedItem[] =>
  reconciliation.lines
    .filter((line) => line.kind === 'CASH' || line.itemId)
    .map((line) => ({
      ...(line.kind === 'CASH'
        ? cashOnHand(line.currency ?? DEFAULT_CURRENCY)
        : {
            id: line.itemId!,
            name: line.label,
            uom: items.find((item) => item.id === line.itemId)?.uom ?? '',
          }),
      // Only a blind count has none, and its page never shows these.
      expected: line.expected ?? '0',
      submitted: line.counted,
      variance: line.variance ?? '0',
    }))
    .sort(byName);

export function StockShiftPage({
  context,
  what,
  blind = false,
  items,
  summary,
  title = 'Shift',
  back,
  onDecided,
}: {
  context: LiveContext;
  /** What is counted, for example "materials left". */
  what: string;
  /** Dispatch: the expected figures stay hidden until the count is saved. */
  blind?: boolean;
  items: readonly StockItem[];
  /** What was done on the open shift, shown beside the count. */
  summary?: (shift: ShiftDto) => React.ReactNode;
  title?: string;
  back?: Heading['back'];
  /** A manager accepting or returning the handover for a department with one lead. */
  onDecided?: () => void;
}): React.ReactElement {
  const { session } = context;
  const heading: Heading = { title, back };
  const { shift, settled, error, reload } = useShift(context);
  const membership = useResource(context, '/api/v1/me', parseMembership);
  const figures = useResource(
    context,
    `/api/v1/shifts/${shift?.id}/reconciliation`,
    parseReconciliation,
    Boolean(shift)
  );
  const refresh = () => {
    reload();
    figures.reload();
  };

  const failed = error ?? figures.error;
  if (failed)
    return (
      <>
        <PageHeader {...heading} />
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the shift"
              action={<Button onClick={refresh}>Try again</Button>}
            >
              {failed}
            </EmptyMessage>
          </div>
        </Panel>
      </>
    );
  // The saved count and its figures are read together; the old figures must not show with it.
  const stale =
    shift?.status === 'DRAFT_HANDOVER' && figures.data?.lines.some((l) => l.expected === null);
  if (!settled || stale || (shift && (!figures.data || !membership.settled)))
    return (
      <>
        <PageHeader {...heading} />
        <p role="status">Loading the shift…</p>
      </>
    );
  if (!shift || !figures.data)
    return (
      <StartShift
        context={context}
        heading={heading}
        what={what}
        blind={blind}
        items={[...items].sort(byName)}
        onStarted={refresh}
      />
    );

  const lines = withNames(figures.data, items);
  const phase = handoverPhase(shift);
  const counting = phase === 'open' || phase === 'needs-review';
  const role = handoverRole(shift, session.displayName, membership.data);
  const outgoing = lastSignature(shift, 'OUTGOING');
  const from = outgoing?.signedByName ?? shift.openedByName;
  const incoming = !counting && role === 'incoming' && can(session, 'shifts:seal');
  const disputed = lastSignature(shift, 'INCOMING');
  const did = summary?.(shift);
  // A new version means someone else moved the shift on, so what was typed no longer applies.
  const key = `${shift.id}-${phase}`;
  const Count = !blind ? HandOver : shift.status === 'DRAFT_HANDOVER' ? HandOverSaved : BlindCount;

  return (
    <>
      <PageHeader
        {...heading}
        description={
          incoming
            ? `${from} is handing over to you, ${session.displayName}.`
            : `${shift.openedByName}, on shift since ${whenExactly(shift.openedAt)}`
        }
      />
      {phase === 'needs-review' && (
        <Notice
          tone="problem"
          title={`${disputed?.signedByName ?? 'The next lead'} counted something different`}
        >
          {disputed?.comment && <p>“{disputed.comment}”</p>}
          Count again, then hand over.
        </Notice>
      )}
      {!counting && !incoming && (
        <Notice tone="waiting" title="Waiting for the next lead to count and accept">
          {role === 'outgoing'
            ? 'Your shift stays open until they do.'
            : `${from}’s shift stays open until they do.`}
        </Notice>
      )}
      {incoming ? (
        <Accept
          key={key}
          context={context}
          what={what}
          shift={shift}
          items={lines}
          from={from}
          comment={outgoing?.comment}
          summary={did}
          onDone={onDecided ?? refresh}
        />
      ) : counting && can(session, 'shifts:open') ? (
        <Count
          key={key}
          context={context}
          what={what}
          shift={shift}
          items={lines}
          summary={did}
          onDone={refresh}
        />
      ) : (
        <Columns>
          <Panel title={`Count of the ${what}`}>
            {counting ? (
              <EmptyMessage title="Not counted yet">
                You can’t hand over this shift. Ask the shift lead.
              </EmptyMessage>
            ) : (
              <CountLines items={lines} heading="Counted" />
            )}
          </Panel>
          <div>
            {did}
            {!counting && (
              <Panel title="Handed over" padded>
                <Facts
                  items={[
                    ...(outgoing
                      ? [{ label: 'Counted', value: whenExactly(outgoing.signedAt) }]
                      : []),
                    ...found(lines, outgoing?.comment),
                  ]}
                />
              </Panel>
            )}
          </div>
        </Columns>
      )}
    </>
  );
}
