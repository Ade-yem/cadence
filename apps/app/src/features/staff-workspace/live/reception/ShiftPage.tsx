/**
 * @file Reception shift: running totals, the cash drawer and outflows, and the two-person handover.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Plus } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  getCurrencySymbol,
  type CashExpenseDto,
  type ExpenseCategory,
  type OrderDto,
  type ShiftDto,
} from '@repo/shared';
import { formatMoney, isAmount } from '../../../api/decimal';
import { parseExpense, parseOrder, parseShift } from '../../../api/operations';
import { Confirmation, Problem } from '../kit';
import { can, useList, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import {
  cashDifference,
  expectedDrawerCash,
  handoverPhase,
  handoverRole,
  openingFloat,
  shiftTotals,
  signed,
  submittedCount,
} from './model';
import { Facts, OrderTable, PageTitle, Rx, SectionTitle, formatDate, formatTime } from './parts';

const TOTALS = [
  ['cash', 'Cash received'],
  ['transfers', 'Bank transfers received'],
  ['credit', 'Credit accrued'],
] as const;

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

function TotalsReview({
  totals,
  format,
  onChange,
}: {
  totals: Record<(typeof TOTALS)[number][0], string>;
  format: (amount: string) => string;
  onChange: (confirmed: Set<string>) => void;
}) {
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const toggle = (key: string) => {
    const next = new Set(confirmed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setConfirmed(next);
    onChange(next);
  };
  return (
    <fieldset className="totals-review">
      <legend>Confirm each shift total</legend>
      {TOTALS.map(([key, text]) => (
        <label key={key}>
          <input
            type="checkbox"
            name={key}
            checked={confirmed.has(key)}
            onChange={() => toggle(key)}
          />
          <span>{text}</span>
          <strong className="mono">{format(totals[key])}</strong>
        </label>
      ))}
    </fieldset>
  );
}

function OutflowForm({
  context,
  currency,
  onSaved,
  onCancel,
}: {
  context: LiveContext;
  currency: string;
  onSaved: (expense: CashExpenseDto) => void;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('OTHER');
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isAmount(amount.trim())) return setError('Enter a positive amount.');
    if (!payee.trim() || !reason.trim()) return setError('Enter who was paid and what it was for.');
    const expense = await submit(
      '/api/v1/expenses',
      {
        departmentId: context.session.departmentId,
        category,
        amount: amount.trim(),
        reason: reason.trim(),
        payee: payee.trim(),
      },
      parseExpense
    );
    if (expense) onSaved(expense);
  };

  return (
    <form
      className="stack cash-outflow-form"
      onSubmit={onSubmit}
      noValidate
      aria-label="Record cash outflow"
    >
      <div className="fields-inline">
        <label>
          Amount ({getCurrencySymbol(currency)})
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>
          Paid to
          <input value={payee} maxLength={160} onChange={(e) => setPayee(e.target.value)} />
        </label>
      </div>
      <label>
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
          {EXPENSE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
      <label>
        What was it for?
        <textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      <div className="heading-actions">
        <button type="submit" className="button primary" disabled={busy || !online}>
          {busy ? 'Saving…' : 'Save cash outflow'}
        </button>
        <button type="button" className="button outline" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The signed-in staff member's membership id, which the session itself does not carry. */
function useMembershipId({ api, scope }: LiveContext): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api
      .request('/api/v1/me', { scope })
      .then((value) => {
        const context = (value as { activeContext?: { membershipId?: unknown } } | null)
          ?.activeContext;
        if (active && typeof context?.membershipId === 'string') setId(context.membershipId);
      })
      .catch(() => {
        /* Fall back to comparing names. */
      });
    return () => {
      active = false;
    };
  }, [api, scope]);
  return id;
}

export function ShiftPage({
  context,
  currency: catalogueCurrency,
}: {
  context: LiveContext;
  /** The business currency, from the priced catalogue, used before any order exists. */
  currency?: string | null;
}): React.ReactElement {
  const { api, scope, session } = context;
  const base = `/workspace/${session.departmentId}`;
  const canOpen = can(session, 'shifts:open');
  const canSeal = can(session, 'shifts:seal');
  const online = useOnline();
  const [shift, setShift] = useState<ShiftDto | null>(null);
  const [closed, setClosed] = useState<ShiftDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<CashExpenseDto[]>([]);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [incomingCount, setIncomingCount] = useState('');
  const [flagging, setFlagging] = useState(false);
  const [report, setReport] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [floatText, setFloatText] = useState('');
  const mut = useSubmit(context);
  const membershipId = useMembershipId(context);

  const orders = useList(context, '/api/v1/orders', parseOrder);
  const expenses = useList(
    context,
    '/api/v1/expenses',
    parseExpense,
    can(session, 'expenses:read')
  );

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await api.request(`/api/v1/shifts/current?departmentId=${session.departmentId}`, {
        scope,
      });
      setShift(res === null || res === undefined ? null : parseShift(res));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the shift.');
    } finally {
      setLoading(false);
    }
  }, [api, scope, session.departmentId]);
  useEffect(() => {
    void load();
  }, [load]);

  const currency = orders.rows?.[0]?.currency ?? catalogueCurrency ?? 'NGN';
  const money = useCallback((amount: string) => formatMoney(amount, currency), [currency]);
  const symbol = getCurrencySymbol(currency);
  const active = shift ?? closed;

  const outflows = useMemo(() => {
    const merged = new Map<string, CashExpenseDto>();
    for (const row of [...recorded, ...(expenses.rows ?? [])]) merged.set(row.id, row);
    return [...merged.values()].filter((row) => !active || row.createdAt >= active.openedAt);
  }, [recorded, expenses.rows, active]);

  const shiftOrders: OrderDto[] = useMemo(
    () => (active ? (orders.rows ?? []).filter((order) => order.createdAt >= active.openedAt) : []),
    [orders.rows, active]
  );
  const totals = active ? shiftTotals(orders.rows ?? [], outflows, active.openedAt) : null;
  const float = active ? openingFloat(active) : '0.0000';
  const expected = totals ? expectedDrawerCash(float, totals) : '0.0000';
  const phase = active ? handoverPhase(active) : 'open';
  const role = active ? handoverRole(active, session.displayName, membershipId) : 'outgoing';
  const submitted = active ? submittedCount(active) : null;
  const shownCount =
    submitted ?? (isAmount(count.trim(), { allowZero: true }) ? count.trim() : null);
  const difference = shownCount === null ? null : cashDifference(shownCount, expected);
  const allConfirmed = TOTALS.every(([key]) => confirmed.has(key));

  const openShift = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const value = floatText.trim() || '0';
    if (!isAmount(value, { allowZero: true }))
      return setLocalError('Enter the opening cash float.');
    setLocalError(null);
    const opened = await mut.submit(
      '/api/v1/shifts/open',
      { departmentId: session.departmentId, counts: [{ kind: 'CASH', counted: value }] },
      parseShift
    );
    if (!opened) return;
    setClosed(null);
    setConfirmed(new Set());
    setCount('');
    setNote('');
    setSaved('Shift opened.');
    await load();
  };

  const submitHandover = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!shift || !totals) return;
    setSaved(null);
    if (!allConfirmed) return setLocalError('Confirm each shift total before handing over.');
    if (!isAmount(count.trim(), { allowZero: true }))
      return setLocalError('Enter the physical cash count.');
    if (difference !== null && difference !== '0.0000' && !note.trim())
      return setLocalError('Explain the difference before handing over.');
    setLocalError(null);
    const drafted = await mut.submit(
      `/api/v1/shifts/${shift.id}/draft-handover`,
      {
        expectedVersion: shift.version,
        counts: [{ kind: 'CASH', counted: count.trim() }],
        ...(note.trim() ? { explanation: note.trim() } : {}),
      },
      parseShift
    );
    if (!drafted) return;
    setSaved('Handover submitted. Your shift stays open until the incoming lead accepts.');
    await load();
  };

  const coSign = async (decision: 'CO_SIGNED' | 'DISPUTED') => {
    if (!shift) return;
    setSaved(null);
    setLocalError(null);
    if (decision === 'CO_SIGNED') {
      if (!allConfirmed) return setLocalError('Confirm each shift total before signing.');
      if (!isAmount(incomingCount.trim(), { allowZero: true }))
        return setLocalError('Enter your independent cash count.');
      if (submitted !== null && Number(incomingCount) !== Number(submitted))
        return setLocalError(
          'Your count differs from the submitted count. Recount the drawer or flag a discrepancy.'
        );
    } else if (!report.trim()) return setLocalError('Describe the discrepancy.');
    const comment =
      decision === 'CO_SIGNED' ? `Independent count: ${incomingCount.trim()}` : report.trim();
    const result = await mut.submit(
      `/api/v1/shifts/${shift.id}/co-sign`,
      { decision, expectedVersion: shift.version, comment },
      parseShift
    );
    if (!result) return;
    setFlagging(false);
    setReport('');
    setIncomingCount('');
    if (decision === 'CO_SIGNED') {
      setClosed(result);
      setFloatText(submitted ?? '');
      setSaved('Shift closed. The handover was accepted.');
    } else setSaved('Handover returned for review.');
    await load();
  };

  const shiftStateText = !active
    ? 'No shift open'
    : phase === 'closed'
      ? 'Shift closed · Accepted'
      : phase === 'awaiting-incoming'
        ? 'Shift open · Awaiting acceptance'
        : phase === 'needs-review'
          ? 'Shift open · Handover needs review'
          : 'Shift open';

  if (loading) return <p role="status">Loading shift…</p>;
  if (loadError)
    return (
      <Rx>
        <PageTitle title="Shift" />
        <p role="alert" className="message error">
          {loadError}
        </p>
        <button className="button outline" onClick={() => void load()}>
          Retry
        </button>
      </Rx>
    );

  const openForm = (
    <form className="stack" onSubmit={openShift} noValidate aria-label="Open shift">
      <label>
        Opening float ({symbol})
        <input
          name="float"
          inputMode="decimal"
          value={floatText}
          placeholder="0"
          onChange={(e) => setFloatText(e.target.value)}
        />
      </label>
      <button type="submit" className="button primary wide" disabled={mut.busy || !online}>
        {mut.busy ? 'Saving…' : 'Open shift'}
      </button>
    </form>
  );

  return (
    <Rx>
      <PageTitle title="Shift">
        <div className="heading-actions">
          <p className="shift-state" role="status">
            <strong>{shiftStateText.split(' · ')[0]}</strong>
            {shiftStateText.includes(' · ') &&
              ` · ${shiftStateText.split(' · ').slice(1).join(' · ')}`}
          </p>
          {can(session, 'expenses:read') && (
            <Link className="button outline" to={`${base}/expenses`}>
              All cash records
            </Link>
          )}
        </div>
      </PageTitle>
      <Confirmation message={saved} />
      <Problem message={localError ?? mut.error} />

      {!shift && (
        <section className="panel padded">
          <SectionTitle title={closed ? 'Open next shift' : 'Open a shift'} />
          {closed && (
            <Facts
              items={[
                ['Submitted by', closed.openedByName],
                ['Status', 'Accepted and sealed'],
              ]}
            />
          )}
          {canOpen ? (
            openForm
          ) : (
            <p className="empty left">No shift is open and you cannot open one.</p>
          )}
        </section>
      )}

      {shift && totals && (
        <>
          <div className="shift-strip" aria-label="Current shift totals">
            {TOTALS.map(([key, text]) => (
              <div key={key}>
                <span>{text}</span>
                <strong>{money(totals[key])}</strong>
              </div>
            ))}
          </div>
          <div className="split shift-split">
            <section className="panel padded">
              <SectionTitle title="Cash drawer">
                {(phase === 'open' || phase === 'needs-review') &&
                  !recording &&
                  can(session, 'expenses:create') && (
                    <button
                      type="button"
                      className="button outline"
                      onClick={() => setRecording(true)}
                    >
                      <Plus size={16} />
                      Record cash outflow
                    </button>
                  )}
              </SectionTitle>
              {recording && (
                <OutflowForm
                  context={context}
                  currency={currency}
                  onCancel={() => setRecording(false)}
                  onSaved={(expense) => {
                    setRecorded((current) => [expense, ...current]);
                    setRecording(false);
                    setSaved(
                      expense.status === 'APPROVED'
                        ? 'Cash outflow recorded.'
                        : 'Cash outflow recorded. It leaves the drawer total once a manager approves it.'
                    );
                    expenses.reload();
                  }}
                />
              )}
              <Facts
                items={[
                  ['Opening float', money(float)],
                  ['Cash received', money(totals.cash)],
                  [
                    'Cash outflows',
                    totals.cashOutflow !== '0.0000' ? `−${money(totals.cashOutflow)}` : money('0'),
                  ],
                  ['Expected cash', money(expected)],
                  ['Counted cash', shownCount === null ? '—' : money(shownCount)],
                  [
                    'Difference',
                    <span
                      key="d"
                      className={difference && difference !== '0.0000' ? 'error-text' : ''}
                    >
                      {difference === null ? '—' : signed(difference, money)}
                    </span>,
                  ],
                ]}
              />
              {outflows.length > 0 && (
                <div className="cash-outflow-list">
                  <SectionTitle title="Cash outflows" />
                  <ul aria-label="Recorded cash outflows">
                    {outflows.map((entry) => (
                      <li className="ledger-line" key={entry.id}>
                        <div>
                          <strong>{entry.payee ?? 'Unnamed payee'}</strong>
                          <small>{entry.reason}</small>
                          <small>
                            {formatDate(entry.createdAt)} · {formatTime(entry.createdAt)} ·{' '}
                            {entry.status === 'PENDING_APPROVAL'
                              ? 'Awaiting approval'
                              : label(entry.status.replace('_', ' '))}
                          </small>
                        </div>
                        <span className="mono number">−{money(entry.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {totals.pendingOutflow !== '0.0000' && (
                <p className="message shift-pending">
                  {money(totals.pendingOutflow)} in cash outflows is awaiting manager approval and
                  is not yet deducted from the expected cash.
                </p>
              )}
            </section>
            <section className="panel padded">
              <SectionTitle title="Shift handover" />
              {(phase === 'open' || phase === 'needs-review') && canOpen && (
                <form
                  className="stack"
                  onSubmit={submitHandover}
                  noValidate
                  aria-label="Submit handover"
                >
                  {phase === 'needs-review' && (
                    <p role="status" className="message error">
                      The incoming lead flagged a discrepancy. Recheck the amounts before
                      resubmitting.
                    </p>
                  )}
                  <p className="muted">Outgoing lead · {session.displayName}</p>
                  <TotalsReview totals={totals} format={money} onChange={setConfirmed} />
                  <label>
                    Physical cash count ({symbol})
                    <input
                      inputMode="decimal"
                      placeholder="Enter amount"
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                    />
                  </label>
                  {(difference !== null && difference !== '0.0000') ||
                  mut.errorCode === 'SHIFT_VARIANCE_REASON_REQUIRED' ? (
                    <label>
                      Explain the difference
                      <textarea
                        value={note}
                        maxLength={500}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </label>
                  ) : null}
                  <button
                    type="submit"
                    className="button primary wide"
                    disabled={mut.busy || !online}
                  >
                    {mut.busy ? 'Saving…' : 'Submit handover'}
                    <ArrowRight size={17} />
                  </button>
                </form>
              )}
              {phase === 'awaiting-incoming' && role === 'outgoing' && (
                <div className="stack">
                  <p className="message">
                    Your shift stays open until another receptionist accepts the handover.
                  </p>
                  <Facts
                    items={[
                      ['Submitted by', shift.openedByName],
                      ['Submitted count', submitted ? money(submitted) : '—'],
                    ]}
                  />
                </div>
              )}
              {phase === 'awaiting-incoming' && role === 'incoming' && canSeal && (
                <div className="stack">
                  <p className="muted">Incoming lead · {session.displayName}</p>
                  <p className="field-hint muted">Submitted by {shift.openedByName}</p>
                  {flagging ? (
                    <form
                      className="stack"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void coSign('DISPUTED');
                      }}
                    >
                      <label>
                        Describe the discrepancy
                        <textarea
                          value={report}
                          maxLength={500}
                          onChange={(e) => setReport(e.target.value)}
                        />
                      </label>
                      <button type="submit" className="button primary wide" disabled={mut.busy}>
                        Return for review
                      </button>
                      <button
                        type="button"
                        className="button outline wide"
                        onClick={() => setFlagging(false)}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <form
                      className="stack"
                      aria-label="Accept handover"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void coSign('CO_SIGNED');
                      }}
                    >
                      <TotalsReview totals={totals} format={money} onChange={setConfirmed} />
                      <label>
                        Independent cash count ({symbol})
                        <input
                          inputMode="decimal"
                          value={incomingCount}
                          onChange={(e) => setIncomingCount(e.target.value)}
                        />
                      </label>
                      <button
                        type="submit"
                        className="button primary wide"
                        disabled={mut.busy || !online}
                      >
                        {difference === '0.0000'
                          ? 'Accept and sign'
                          : 'Acknowledge variance and sign'}
                      </button>
                      <button
                        type="button"
                        className="button outline wide"
                        onClick={() => setFlagging(true)}
                      >
                        Flag a discrepancy
                      </button>
                    </form>
                  )}
                </div>
              )}
              {phase === 'open' && !canOpen && (
                <p className="empty left">You cannot submit a handover for this shift.</p>
              )}
            </section>
          </div>
          {(phase === 'awaiting-incoming' || phase === 'needs-review') && (
            <section
              id="handover-orders"
              className="panel order-panel activity-panel"
              aria-label="Orders handed over"
            >
              <div className="table-toolbar">
                <SectionTitle title="Orders handed over" />
              </div>
              <OrderTable
                orders={shiftOrders}
                hrefFor={(order) => `${base}/records/${order.id}?from=shift`}
              />
              {shiftOrders.length === 0 && (
                <p className="empty">No orders were taken during this shift.</p>
              )}
            </section>
          )}
        </>
      )}
    </Rx>
  );
}
