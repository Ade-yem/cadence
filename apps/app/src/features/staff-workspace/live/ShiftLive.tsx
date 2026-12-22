/**
 * @file Manager workspace shift & handover page: open shift, closing counts, variance review, and co-sign.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ShiftCountInput, ShiftDto, ShiftReconciliationDto } from '@repo/shared';
import { formatMoney, formatQuantity, isAmount } from '../../api/decimal';
import { parseReconciliation, parseShift } from '../../api/operations';
import type { CatalogItem } from '@repo/ui/api/contracts';
import {
  Confirmation,
  Field,
  PageHeader,
  Problem,
  StatusChip,
  SubmitButton,
  type ChipTone,
} from './kit';
import { can, useOnline, useSubmit, type LiveContext } from './kit-hooks';

const SHIFT_CHIP: Record<ShiftDto['status'], { label: string; tone: ChipTone }> = {
  OPEN: { label: 'Open', tone: 'pending' },
  DRAFT_HANDOVER: { label: 'Draft handover', tone: 'pending' },
  AWAITING_INCOMING_SIGNOFF: { label: 'Awaiting co-sign', tone: 'pending' },
  SEALED: { label: 'Sealed', tone: 'posted' },
  DISPUTED: { label: 'Disputed', tone: 'danger' },
};

export function ShiftPage({
  context,
  items,
}: {
  context: LiveContext;
  items: CatalogItem[];
}): React.ReactElement {
  const { api, scope, session } = context;
  const canOpen = can(session, 'shifts:open');
  const canSeal = can(session, 'shifts:seal');
  const online = useOnline();

  const rawItems = useMemo(
    () => items.filter((i) => i.itemType === 'RAW_MATERIAL' && i.status === 'ACTIVE'),
    [items]
  );

  const [shift, setShift] = useState<ShiftDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recon, setRecon] = useState<ShiftReconciliationDto | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [cashCount, setCashCount] = useState('0');
  const [itemCounts, setItemCounts] = useState<Record<string, string>>({});
  const [explanation, setExplanation] = useState('');
  const [coSignComment, setCoSignComment] = useState('');

  const mut = useSubmit(context);

  const loadCurrent = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.request(`/api/v1/shifts/current?departmentId=${session.departmentId}`, {
        scope,
      });
      const current = res === null || res === undefined ? null : parseShift(res);
      setShift(current);
      if (
        current &&
        (current.status === 'AWAITING_INCOMING_SIGNOFF' ||
          current.status === 'DISPUTED' ||
          current.status === 'SEALED')
      ) {
        const rec = parseReconciliation(
          await api.request(`/api/v1/shifts/${current.id}/reconciliation`, { scope })
        );
        setRecon(rec);
      } else {
        setRecon(null);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load shift.');
    } finally {
      setLoading(false);
    }
  }, [api, scope, session.departmentId]);

  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent]);

  const buildCountInputs = () => {
    const counts: ShiftCountInput[] = [{ kind: 'CASH', counted: cashCount.trim() || '0' }];
    for (const item of rawItems) {
      const val = (itemCounts[item.id] ?? '0').trim() || '0';
      if (!isAmount(val, { allowZero: true })) {
        mut.setError(`Enter a valid count for ${item.name}.`);
        return null;
      }
      counts.push({ kind: 'ITEM' as const, itemId: item.id, counted: val });
    }
    if (!isAmount(cashCount.trim() || '0', { allowZero: true })) {
      mut.setError('Enter a valid cash count.');
      return null;
    }
    return counts;
  };

  const onOpenShift = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const counts = buildCountInputs();
    if (!counts) return;
    const opened = await mut.submit(
      '/api/v1/shifts/open',
      { departmentId: session.departmentId, counts },
      parseShift
    );
    if (!opened) return;
    setSaved('Shift opened.');
    setCashCount('0');
    setItemCounts({});
    await loadCurrent();
  };

  const onDraftHandover = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!shift) return;
    setSaved(null);
    const counts = buildCountInputs();
    if (!counts) return;
    const drafted = await mut.submit(
      `/api/v1/shifts/${shift.id}/draft-handover`,
      {
        expectedVersion: shift.version,
        counts,
        ...(explanation.trim() ? { explanation: explanation.trim() } : {}),
      },
      parseShift
    );
    if (!drafted) return;
    setSaved('Handover submitted for incoming co-sign.');
    await loadCurrent();
  };

  const onCoSign = async (decision: 'CO_SIGNED' | 'DISPUTED') => {
    if (!shift) return;
    setSaved(null);
    const result = await mut.submit(
      `/api/v1/shifts/${shift.id}/co-sign`,
      {
        decision,
        expectedVersion: shift.version,
        ...(coSignComment.trim() ? { comment: coSignComment.trim() } : {}),
      },
      parseShift
    );
    if (!result) return;
    setSaved(decision === 'CO_SIGNED' ? 'Shift sealed.' : 'Shift marked as disputed.');
    await loadCurrent();
  };

  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Shift & handover"
        description="Opening counts, closing reconciliation, and incoming co-sign."
      />

      <Confirmation message={saved} />
      <Problem message={mut.error} />

      {loading ? (
        <p role="status">Loading shift…</p>
      ) : loadError ? (
        <section className="pg-card">
          <p role="alert">{loadError}</p>
          <button type="button" className="pg-btn pg-btn-quiet" onClick={() => void loadCurrent()}>
            Retry
          </button>
        </section>
      ) : !shift ? (
        canOpen ? (
          <form className="pg-card pg-wrap" onSubmit={onOpenShift} noValidate>
            <h2 className="pg-card-title">Open a new shift</h2>
            <Field label="Opening cash on hand">
              {(id) => (
                <input
                  id={id}
                  className="pg-input"
                  inputMode="decimal"
                  value={cashCount}
                  onChange={(e) => setCashCount(e.target.value)}
                />
              )}
            </Field>
            {rawItems.map((item) => (
              <Field key={item.id} label={`Opening ${item.name} (${item.uom})`}>
                {(id) => (
                  <input
                    id={id}
                    className="pg-input"
                    inputMode="decimal"
                    value={itemCounts[item.id] ?? '0'}
                    onChange={(e) =>
                      setItemCounts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                  />
                )}
              </Field>
            ))}
            <SubmitButton busy={mut.busy} online={online}>
              Open shift
            </SubmitButton>
          </form>
        ) : (
          <section className="pg-card pg-empty">
            No shift is currently open for this department.
          </section>
        )
      ) : (
        <div className="pg-wrap">
          <section className="pg-card pg-wrap">
            <div className="pg-card-head">
              <div>
                <h2 className="pg-card-title">Current shift</h2>
                <p className="pg-row-sub">
                  Opened by {shift.openedByName} ·{' '}
                  <span className="pg-mono">{new Date(shift.openedAt).toLocaleString()}</span>
                </p>
              </div>
              <StatusChip
                tone={SHIFT_CHIP[shift.status].tone}
                label={SHIFT_CHIP[shift.status].label}
              />
            </div>

            {shift.status === 'OPEN' || shift.status === 'DRAFT_HANDOVER' ? (
              canOpen ? (
                <form className="pg-wrap" onSubmit={onDraftHandover} noValidate>
                  <h3 className="pg-card-title">Closing counts for handover</h3>
                  <Field label="Closing cash on hand">
                    {(id) => (
                      <input
                        id={id}
                        className="pg-input"
                        inputMode="decimal"
                        value={cashCount}
                        onChange={(e) => setCashCount(e.target.value)}
                      />
                    )}
                  </Field>
                  {rawItems.map((item) => (
                    <Field key={item.id} label={`Closing ${item.name} (${item.uom})`}>
                      {(id) => (
                        <input
                          id={id}
                          className="pg-input"
                          inputMode="decimal"
                          value={itemCounts[item.id] ?? '0'}
                          onChange={(e) =>
                            setItemCounts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                        />
                      )}
                    </Field>
                  ))}
                  <Field label="Variance explanation (required if any count differs)">
                    {(id) => (
                      <input
                        id={id}
                        className="pg-input"
                        maxLength={500}
                        value={explanation}
                        onChange={(e) => setExplanation(e.target.value)}
                      />
                    )}
                  </Field>
                  <SubmitButton busy={mut.busy} online={online}>
                    Submit handover
                  </SubmitButton>
                </form>
              ) : null
            ) : null}

            {recon ? (
              <div className="pg-wrap" style={{ gap: '12px' }}>
                <h3 className="pg-card-title">Reconciliation</h3>
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="is-num">Expected</th>
                      <th className="is-num">Counted</th>
                      <th className="is-num">Variance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recon.lines.map((line) => (
                      <tr key={`${line.kind}:${line.itemId ?? 'cash'}`}>
                        <td>{line.label}</td>
                        <td className="is-num">
                          {line.currency
                            ? formatMoney(line.expected, line.currency)
                            : formatQuantity(line.expected)}
                        </td>
                        <td className="is-num">
                          {line.currency
                            ? formatMoney(line.counted, line.currency)
                            : formatQuantity(line.counted)}
                        </td>
                        <td className="is-num">
                          {line.currency
                            ? formatMoney(line.variance, line.currency)
                            : formatQuantity(line.variance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {shift.status === 'AWAITING_INCOMING_SIGNOFF' && canSeal ? (
              <div className="pg-wrap" style={{ gap: '12px' }}>
                <Field label="Co-sign comment (optional)">
                  {(id) => (
                    <input
                      id={id}
                      className="pg-input"
                      maxLength={500}
                      value={coSignComment}
                      onChange={(e) => setCoSignComment(e.target.value)}
                    />
                  )}
                </Field>
                <div className="pg-row-meta">
                  <button
                    type="button"
                    className="pg-btn"
                    disabled={mut.busy || !online}
                    onClick={() => void onCoSign('CO_SIGNED')}
                  >
                    Co-sign & seal
                  </button>
                  <button
                    type="button"
                    className="pg-btn pg-btn-danger"
                    disabled={mut.busy || !online}
                    onClick={() => void onCoSign('DISPUTED')}
                  >
                    Dispute
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
