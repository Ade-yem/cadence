/**
 * @file Cash: summary strip, approval queue, record cash drawer, and filterable ledger.
 */
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { EXPENSE_CATEGORIES, type CashExpenseDto, type ExpenseCategory } from '@repo/shared';
import { formatMoney, isAmount, totalsByCurrency } from '../../api/decimal';
import { parseExpense } from '../../api/operations';
import {
  Confirmation,
  DetailPanel,
  Field,
  FilterBar,
  ListState,
  PageHeader,
  Problem,
  StatusChip,
  SubmitButton,
  type ChipTone,
} from './kit';
import { can, useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

interface Draft {
  category: ExpenseCategory;
  amount: string;
  reason: string;
  payee: string;
}

const emptyDraft = (): Draft => ({ category: 'FUEL', amount: '', reason: '', payee: '' });
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    EXPENSE_CATEGORIES.includes(d.category) &&
    [d.amount, d.reason, d.payee].every((v) => typeof v === 'string')
  );
};

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const STATUS_META: Record<CashExpenseDto['status'], { label: string; tone: ChipTone }> = {
  PENDING_APPROVAL: { label: 'Awaiting approval', tone: 'pending' },
  APPROVED: { label: 'Approved', tone: 'posted' },
  REJECTED: { label: 'Rejected', tone: 'muted' },
  REVERSED: { label: 'Reversed', tone: 'muted' },
};

const formatCurrencyTotals = (rows: CashExpenseDto[]) => {
  const totals = totalsByCurrency(rows.map((r) => ({ amount: r.amount, currency: r.currency })));
  return totals.length ? totals.join(' · ') : '—';
};

export function CashPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const canCreate = can(session, 'expenses:create');
  const canRead = can(session, 'expenses:read');
  const canApprove = can(session, 'expenses:approve');
  const canReverse = can(session, 'ledger:reverse');

  const list = useList(context, '/api/v1/expenses', parseExpense, canRead);
  const [draft, setDraft, clear] = useDraft(session, 'expense', emptyDraft, isDraft);
  const entry = useSubmit(context);
  const decision = useSubmit(context);
  const reversal = useSubmit(context);
  const online = useOnline();

  const [saved, setSaved] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<CashExpenseDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<CashExpenseDto | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const set = (key: keyof Draft) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }) as Draft);

  const rows = list.rows ?? [];
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  const pendingQueue = useMemo(
    () =>
      rows
        .filter((r) => r.status === 'PENDING_APPROVAL')
        .slice()
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [rows]
  );

  const summary = useMemo(() => {
    const now = new Date();
    const todayKey = isoDay(now);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    const awaiting = rows.filter((r) => r.status === 'PENDING_APPROVAL');
    const approvedToday = rows.filter(
      (r) => r.status === 'APPROVED' && isoDay(new Date(r.createdAt)) === todayKey
    );
    const approvedWeek = rows.filter((r) => r.status === 'APPROVED' && r.createdAt >= sevenDaysAgo);
    return { awaiting, approvedToday, approvedWeek };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.number.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        (r.payee ?? '').toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, categoryFilter, search]);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    if (!isAmount(draft.amount.trim()))
      return entry.setError('Enter an amount above zero, with at most 4 decimal places.');
    if (!draft.reason.trim()) return entry.setError('Explain what the money was for.');
    const expense = await entry.submit(
      '/api/v1/expenses',
      {
        departmentId: session.departmentId,
        category: draft.category,
        amount: draft.amount.trim(),
        reason: draft.reason.trim(),
        ...(draft.payee.trim() ? { payee: draft.payee.trim() } : {}),
      },
      parseExpense
    );
    if (!expense) return;
    clear();
    setFormOpen(false);
    setSaved(
      expense.status === 'APPROVED'
        ? `${expense.number} recorded and approved automatically.`
        : `${expense.number} recorded and waiting for approval.`
    );
    if (canRead) list.reload();
  };

  const approve = async (expense: CashExpenseDto) => {
    setSaved(null);
    const result = await decision.submit(
      `/api/v1/expenses/${expense.id}/approve`,
      { expectedVersion: expense.version },
      parseExpense
    );
    if (result) {
      setSaved(`${result.number} approved.`);
      list.reload();
      return;
    }
    list.reload();
  };

  const submitReject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setRejectError('Enter a reason for rejecting this entry.');
      return;
    }
    setRejectError(null);
    setSaved(null);
    const result = await decision.submit(
      `/api/v1/expenses/${rejectTarget.id}/reject`,
      { expectedVersion: rejectTarget.version, reason: rejectReason.trim() },
      parseExpense
    );
    if (result) {
      setSaved(`${result.number} rejected.`);
      setRejectTarget(null);
      setRejectReason('');
      list.reload();
      return;
    }
    setRejectTarget(null);
    list.reload();
  };

  const submitReverse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('Enter a reason for reversing this entry.');
      return;
    }
    setReverseError(null);
    setSaved(null);
    const result = await reversal.submit(
      `/api/v1/expenses/${reverseTarget.id}/reverse`,
      { reason: reverseReason.trim() },
      parseExpense
    );
    if (result) {
      setSaved(`${reverseTarget.number} reversed by ${result.number}.`);
      setReverseTarget(null);
      setReverseReason('');
      setSelectedId(result.id);
      list.reload();
    }
  };

  const formBody = (
    <form className="pg-wrap" onSubmit={onSubmit} noValidate>
      <Field label="Category">
        {(id) => (
          <select
            id={id}
            className="pg-select"
            value={draft.category}
            onChange={(e) => set('category')(e.target.value)}
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Amount">
        {(id) => (
          <input
            id={id}
            className="pg-input"
            inputMode="decimal"
            value={draft.amount}
            onChange={(e) => set('amount')(e.target.value)}
          />
        )}
      </Field>
      <Field label="Reason">
        {(id) => (
          <input
            id={id}
            className="pg-input"
            maxLength={500}
            value={draft.reason}
            onChange={(e) => set('reason')(e.target.value)}
          />
        )}
      </Field>
      <Field label="Paid to (optional)">
        {(id) => (
          <input
            id={id}
            className="pg-input"
            maxLength={160}
            value={draft.payee}
            onChange={(e) => set('payee')(e.target.value)}
          />
        )}
      </Field>
      <Problem message={entry.error} />
      <SubmitButton busy={entry.busy} online={online}>
        Record expense
      </SubmitButton>
    </form>
  );

  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Cash"
        description="Cash paid out, with a reason for each."
        action={
          canCreate && canRead ? (
            <button type="button" className="pg-btn" onClick={() => setFormOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>Record cash</span>
            </button>
          ) : undefined
        }
      />

      <Confirmation message={saved} />
      <Problem
        message={
          decision.errorCode === 'STALE_VERSION'
            ? 'This entry changed. Reloaded the latest version.'
            : decision.error
        }
      />

      {canCreate && !canRead ? <section className="pg-card">{formBody}</section> : null}

      {canRead ? (
        <>
          <section className="pg-summary-strip" aria-label="Cash summary">
            <div className="pg-summary-tile">
              <p className="pg-summary-label">Awaiting approval</p>
              <p className="pg-summary-value">{formatCurrencyTotals(summary.awaiting)}</p>
              <p className="pg-summary-sub">{summary.awaiting.length} pending</p>
            </div>
            <div className="pg-summary-tile">
              <p className="pg-summary-label">Approved today</p>
              <p className="pg-summary-value">{formatCurrencyTotals(summary.approvedToday)}</p>
              <p className="pg-summary-sub">{summary.approvedToday.length} entries</p>
            </div>
            <div className="pg-summary-tile">
              <p className="pg-summary-label">Approved last 7 days</p>
              <p className="pg-summary-value">{formatCurrencyTotals(summary.approvedWeek)}</p>
              <p className="pg-summary-sub">{summary.approvedWeek.length} entries</p>
            </div>
          </section>

          {canApprove && pendingQueue.length > 0 ? (
            <section className="pg-card pg-queue" aria-label="Needs your decision">
              <div className="pg-card-head">
                <h2 className="pg-card-title">Needs your decision</h2>
                <span className="pg-mono">{pendingQueue.length} awaiting</span>
              </div>
              <div className="pg-list">
                {pendingQueue.map((item) => (
                  <div className="pg-row" key={item.id}>
                    <div className="pg-row-main">
                      <p className="pg-row-title">
                        <span className="pg-mono">{item.number}</span> · {label(item.category)}
                      </p>
                      <p className="pg-row-sub">
                        {item.reason}
                        {item.payee ? ` · ${item.payee}` : ''}
                      </p>
                    </div>
                    <div className="pg-row-meta">
                      <span className="pg-amount">{formatMoney(item.amount, item.currency)}</span>
                      <button
                        type="button"
                        className="pg-btn pg-btn-danger"
                        disabled={decision.busy || !online}
                        aria-label={`Reject ${item.number}`}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason('');
                          setRejectError(null);
                        }}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="pg-btn"
                        disabled={decision.busy || !online}
                        aria-label={`Approve ${item.number}`}
                        onClick={() => void approve(item)}
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="pg-card" aria-label="Cash ledger">
            <FilterBar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search number, reason, payee"
              searchLabel="Search cash entries"
              activeTab={statusFilter}
              onTabChange={setStatusFilter}
              totalCount={filtered.length}
              tabs={[
                { value: 'ALL', label: 'All', count: rows.length },
                {
                  value: 'PENDING_APPROVAL',
                  label: 'Awaiting',
                  count: rows.filter((r) => r.status === 'PENDING_APPROVAL').length,
                },
                {
                  value: 'APPROVED',
                  label: 'Approved',
                  count: rows.filter((r) => r.status === 'APPROVED').length,
                },
                {
                  value: 'REJECTED',
                  label: 'Rejected',
                  count: rows.filter((r) => r.status === 'REJECTED').length,
                },
                {
                  value: 'REVERSED',
                  label: 'Reversed',
                  count: rows.filter((r) => r.status === 'REVERSED').length,
                },
              ]}
            >
              <label className="sr-only" htmlFor="cash-cat-filter">
                Category filter
              </label>
              <select
                id="cash-cat-filter"
                className="pg-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="ALL">All categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </FilterBar>

            <ListState
              list={{ ...list, rows: filtered }}
              empty="No cash entries match these filters."
            >
              <div className="pg-list">
                {filtered.map((item) => {
                  const chip = STATUS_META[item.status];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="pg-row pg-row-btn"
                      aria-label={`${item.number} · ${label(item.category)}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="pg-row-main">
                        <p className="pg-row-title">
                          <span className="pg-mono">{item.number}</span> · {label(item.category)}
                        </p>
                        <p className="pg-row-sub">
                          {item.reason}
                          {item.payee ? ` · ${item.payee}` : ''}
                        </p>
                      </div>
                      <div className="pg-row-meta">
                        <StatusChip tone={chip.tone} label={chip.label} />
                        <span className="pg-amount">{formatMoney(item.amount, item.currency)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </ListState>
          </section>
        </>
      ) : null}

      <DetailPanel
        open={formOpen}
        title="Record cash"
        kicker={kicker}
        subtitle="Saved locally until the server confirms."
        onClose={() => setFormOpen(false)}
      >
        {formBody}
      </DetailPanel>

      <DetailPanel
        open={!!selected}
        title={selected ? selected.number : ''}
        kicker={selected ? label(selected.category) : undefined}
        subtitle={selected ? new Date(selected.createdAt).toLocaleString() : undefined}
        onClose={() => setSelectedId(null)}
        footer={
          selected && canReverse && selected.status === 'APPROVED' ? (
            <button
              type="button"
              className="pg-btn pg-btn-danger"
              disabled={!online}
              onClick={() => {
                setReverseTarget(selected);
                setReverseReason('');
                setReverseError(null);
              }}
            >
              Reverse entry
            </button>
          ) : undefined
        }
      >
        {selected ? (
          <>
            <StatusChip
              tone={STATUS_META[selected.status].tone}
              label={STATUS_META[selected.status].label}
            />
            <dl className="pg-dl">
              <div>
                <dt>Amount</dt>
                <dd className="pg-mono">{formatMoney(selected.amount, selected.currency)}</dd>
              </div>
              <div>
                <dt>Paid to</dt>
                <dd>{selected.payee ?? '—'}</dd>
              </div>
              <div>
                <dt>Reason</dt>
                <dd>{selected.reason}</dd>
              </div>
              {selected.decisionNote ? (
                <div>
                  <dt>Decision note</dt>
                  <dd>{selected.decisionNote}</dd>
                </div>
              ) : null}
              {selected.reversesExpenseId ? (
                <div>
                  <dt>Reverses</dt>
                  <dd>
                    <button
                      type="button"
                      className="pg-btn pg-btn-quiet"
                      onClick={() => setSelectedId(selected.reversesExpenseId)}
                    >
                      View original entry
                    </button>
                  </dd>
                </div>
              ) : null}
            </dl>
          </>
        ) : null}
      </DetailPanel>

      <DetailPanel
        open={!!rejectTarget}
        title={rejectTarget ? `Reject ${rejectTarget.number}` : ''}
        subtitle="Provide a reason so the staff member knows what to correct."
        onClose={() => setRejectTarget(null)}
      >
        <form className="pg-wrap" onSubmit={submitReject} noValidate>
          <Field label="Rejection reason">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                autoFocus
                maxLength={500}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            )}
          </Field>
          <Problem message={rejectError} />
          <div className="pg-row-meta">
            <button
              type="submit"
              className="pg-btn pg-btn-danger"
              disabled={decision.busy || !online}
            >
              Confirm reject
            </button>
            <button
              type="button"
              className="pg-btn pg-btn-quiet"
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      </DetailPanel>

      <DetailPanel
        open={!!reverseTarget}
        title={reverseTarget ? `Reverse ${reverseTarget.number}` : ''}
        subtitle="Creates a linked reversing entry. The original record is never edited."
        onClose={() => setReverseTarget(null)}
      >
        <form className="pg-wrap" onSubmit={submitReverse} noValidate>
          <Field label="Reversal reason">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                autoFocus
                maxLength={500}
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
              />
            )}
          </Field>
          <Problem message={reverseError ?? reversal.error} />
          <div className="pg-row-meta">
            <button
              type="submit"
              className="pg-btn pg-btn-danger"
              disabled={reversal.busy || !online}
            >
              Confirm reversal
            </button>
            <button
              type="button"
              className="pg-btn pg-btn-quiet"
              onClick={() => setReverseTarget(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      </DetailPanel>
    </div>
  );
}
