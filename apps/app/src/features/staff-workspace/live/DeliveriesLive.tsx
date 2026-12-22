/**
 * @file Manager workspace: record deliveries (two-column with live decimal totals) and receiving ledger.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { ProcurementReceiptDto, PurchaseOrderDto } from '@repo/shared';
import {
  formatMoney,
  formatQuantity,
  isAmount,
  isQuantity,
  scaled,
  unscaled,
} from '../../api/decimal';
import { parsePurchaseOrder, parseReceipt } from '../../api/operations';
import type { ApiSupplier, CatalogItem } from '@repo/ui/api/contracts';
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

interface Line {
  itemId: string;
  quantity: string;
  unitCost: string;
}

interface Draft {
  supplierId: string;
  supplierReference: string;
  receivedOn: string;
  notes: string;
  lines: Line[];
}

const today = () => new Date().toLocaleDateString('en-CA');
const emptyLine = (): Line => ({ itemId: '', quantity: '', unitCost: '' });
const emptyDraft = (): Draft => ({
  supplierId: '',
  supplierReference: '',
  receivedOn: today(),
  notes: '',
  lines: [emptyLine()],
});

const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    [d.supplierId, d.supplierReference, d.receivedOn, d.notes].every(
      (v) => typeof v === 'string'
    ) &&
    Array.isArray(d.lines) &&
    d.lines.length > 0 &&
    d.lines.every((l) => [l?.itemId, l?.quantity, l?.unitCost].every((v) => typeof v === 'string'))
  );
};

function computeLineScaled(quantity: string, unitCost: string): bigint | null {
  const q = quantity.trim();
  const c = unitCost.trim();
  if (!isAmount(q) || !isAmount(c, { allowZero: true })) return null;
  return (scaled(q) * scaled(c)) / 10_000n;
}

function validate(draft: Draft, items: CatalogItem[]): string | null {
  if (!draft.supplierId) return 'Choose a supplier.';
  if (!draft.supplierReference.trim()) return "Enter the supplier's reference.";
  if (!draft.receivedOn) return 'Choose the date received.';
  const chosen = new Set<string>();
  for (const [i, line] of draft.lines.entries()) {
    const item = items.find((x) => x.id === line.itemId);
    if (!item) return `Choose the material on line ${i + 1}.`;
    if (chosen.has(item.id)) return `${item.name} appears on two lines. Enter each material once.`;
    chosen.add(item.id);
    if (!isQuantity(line.quantity.trim(), item.uom))
      return item.uom === 'EACH'
        ? `Enter a whole number of ${item.name}.`
        : `Enter a quantity of ${item.name} above zero, with at most 4 decimal places.`;
    if (!isAmount(line.unitCost.trim(), { allowZero: true }))
      return `Enter the unit cost of ${item.name}, with at most 4 decimal places.`;
  }
  return null;
}

export function ReceiptForm({
  context,
  items,
  suppliers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  suppliers: ApiSupplier[];
}): React.ReactElement {
  const { session } = context;
  const [searchParams] = useSearchParams();
  const poId = searchParams.get('po');
  const [linkedPo, setLinkedPo] = useState<PurchaseOrderDto | null>(null);
  const [draft, setDraft, clear] = useDraft(session, 'receipt', emptyDraft, isDraft);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!poId) {
      setLinkedPo(null);
      return;
    }
    const controller = new AbortController();
    context.api
      .request(`/api/v1/procurement/purchase-orders/${poId}`, {
        scope: context.scope,
        signal: controller.signal,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        const po = parsePurchaseOrder(res);
        setLinkedPo(po);
        const remainingLines = po.lines
          .map((l) => ({
            itemId: l.itemId,
            remaining: scaled(l.orderedQuantity) - scaled(l.receivedQuantity),
            expectedUnitCost: l.expectedUnitCost,
          }))
          .filter((l) => l.remaining > 0n);
        setDraft((prev) => ({
          ...prev,
          supplierId: po.supplierId,
          lines: remainingLines.length
            ? remainingLines.map((l) => ({
                itemId: l.itemId,
                quantity: formatQuantity(unscaled(l.remaining)),
                unitCost: formatQuantity(l.expectedUnitCost),
              }))
            : prev.lines,
        }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setLinkedPo(null);
      });
    return () => controller.abort();
  }, [poId, context.api, context.scope, setDraft]);

  const rawItems = useMemo(
    () => items.filter((i) => i.itemType === 'RAW_MATERIAL' && i.status === 'ACTIVE'),
    [items]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.status === 'ACTIVE'),
    [suppliers]
  );
  const currency = rawItems[0]?.currency ?? items[0]?.currency ?? 'NGN';
  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;

  const set = (key: keyof Omit<Draft, 'lines'>) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setLine = (index: number, key: keyof Line, value: string) =>
    setDraft((d) => ({
      ...d,
      lines: d.lines.map((l, i) => (i === index ? { ...l, [key]: value } : l)),
    }));

  const summaryLines = useMemo(() => {
    let totalScaled = 0n;
    const computed = draft.lines.map((line, idx) => {
      const item = items.find((i) => i.id === line.itemId);
      const lineScaled = computeLineScaled(line.quantity, line.unitCost);
      if (lineScaled !== null) totalScaled += lineScaled;
      return {
        key: `${idx}-${line.itemId}`,
        name: item?.name ?? `Line ${idx + 1}`,
        uom: item?.uom ?? '',
        quantity: line.quantity.trim(),
        total: lineScaled !== null ? formatMoney(unscaled(lineScaled), currency) : '—',
      };
    });
    return {
      lines: computed,
      receiptTotal: formatMoney(unscaled(totalScaled), currency),
    };
  }, [draft.lines, items, currency]);

  const selectedSupplier = suppliers.find((s) => s.id === draft.supplierId)?.name ?? 'Not selected';

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const problem = validate(draft, items);
    if (problem) return setError(problem);
    const receipt = await submit(
      '/api/v1/procurement/receipts',
      {
        supplierId: draft.supplierId,
        departmentId: session.departmentId,
        ...(linkedPo ? { purchaseOrderId: linkedPo.id } : {}),
        supplierReference: draft.supplierReference.trim(),
        receivedOn: draft.receivedOn,
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
        lines: draft.lines.map((l) => ({
          itemId: l.itemId,
          quantity: l.quantity.trim(),
          unitCost: l.unitCost.trim(),
        })),
      },
      parseReceipt
    );
    if (!receipt) return;
    clear();
    setSaved(
      `Delivery ${receipt.number} recorded: ${formatMoney(receipt.totalAmount, receipt.currency)}.`
    );
  };

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Record a delivery"
        description="Raw materials received into stock."
      />
      <Confirmation message={saved} />

      <div className="pg-split">
        <form className="pg-card pg-wrap" onSubmit={onSubmit} noValidate>
          <Field label="Supplier">
            {(id) => (
              <select
                id={id}
                className="pg-select"
                value={draft.supplierId}
                onChange={(e) => set('supplierId')(e.target.value)}
              >
                <option value="">Choose a supplier</option>
                {activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Supplier reference">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                maxLength={80}
                value={draft.supplierReference}
                onChange={(e) => set('supplierReference')(e.target.value)}
              />
            )}
          </Field>
          <Field label="Date received">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                type="date"
                value={draft.receivedOn}
                onChange={(e) => set('receivedOn')(e.target.value)}
              />
            )}
          </Field>
          <Field label="Notes (optional)">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                maxLength={500}
                value={draft.notes}
                onChange={(e) => set('notes')(e.target.value)}
              />
            )}
          </Field>

          {draft.lines.map((line, index) => (
            <fieldset key={index} className="pg-card" style={{ padding: '16px' }}>
              <legend className="pg-mono">Line {index + 1}</legend>
              <div className="pg-wrap" style={{ gap: '12px' }}>
                <Field label={`Material ${index + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      className="pg-select"
                      value={line.itemId}
                      onChange={(e) => setLine(index, 'itemId', e.target.value)}
                    >
                      <option value="">Choose a material</option>
                      {rawItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.uom})
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={`Quantity ${index + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      className="pg-input"
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => setLine(index, 'quantity', e.target.value)}
                    />
                  )}
                </Field>
                <Field label={`Unit cost ${index + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      className="pg-input"
                      inputMode="decimal"
                      value={line.unitCost}
                      onChange={(e) => setLine(index, 'unitCost', e.target.value)}
                    />
                  )}
                </Field>
                {draft.lines.length > 1 ? (
                  <button
                    type="button"
                    className="pg-btn pg-btn-quiet"
                    onClick={() =>
                      setDraft((d) => ({ ...d, lines: d.lines.filter((_, i) => i !== index) }))
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Remove line {index + 1}</span>
                  </button>
                ) : null}
              </div>
            </fieldset>
          ))}

          <div>
            <button
              type="button"
              className="pg-btn pg-btn-quiet"
              onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, emptyLine()] }))}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add line</span>
            </button>
          </div>

          <Problem message={error} />
          <SubmitButton busy={busy} online={online}>
            Record delivery
          </SubmitButton>
        </form>

        <aside className="pg-card pg-sticky" aria-label="Delivery summary">
          <h2 className="pg-card-title">Delivery summary</h2>
          {linkedPo ? (
            <p className="pg-banner is-info" style={{ marginTop: '12px' }}>
              Receiving against <span className="pg-mono">{linkedPo.number}</span>
            </p>
          ) : null}
          <dl className="pg-dl" style={{ marginTop: '12px' }}>
            <div>
              <dt>Supplier</dt>
              <dd>{selectedSupplier}</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd className="pg-mono">{draft.receivedOn || '—'}</dd>
            </div>
          </dl>
          <table className="pg-table" style={{ marginTop: '16px' }}>
            <thead>
              <tr>
                <th>Material</th>
                <th className="is-num">Qty</th>
                <th className="is-num">Line total</th>
              </tr>
            </thead>
            <tbody>
              {summaryLines.lines.map((l) => (
                <tr key={l.key}>
                  <td>{l.name}</td>
                  <td className="is-num">{l.quantity || '—'}</td>
                  <td className="is-num">{l.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pg-pagination">
            <span>Receipt total</span>
            <strong className="pg-amount">{summaryLines.receiptTotal}</strong>
          </div>
        </aside>
      </div>
    </div>
  );
}

const RECEIPT_STATUS: Record<ProcurementReceiptDto['status'], { label: string; tone: ChipTone }> = {
  POSTED: { label: 'Posted', tone: 'posted' },
  REVERSED: { label: 'Reversed', tone: 'muted' },
};

export function ReceiptLedger({
  context,
  items,
  suppliers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  suppliers: ApiSupplier[];
}): React.ReactElement {
  const { session } = context;
  const canCreate = can(session, 'procurement:create');
  const canReverse = can(session, 'ledger:reverse');
  const list = useList(context, '/api/v1/procurement/receipts', parseReceipt);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<ProcurementReceiptDto | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState('');

  const itemName = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const itemUom = (id: string) => items.find((i) => i.id === id)?.uom ?? '';
  const supplierName = (id: string) => suppliers.find((s) => s.id === id)?.name ?? id;

  const rows = list.rows ?? [];
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  const reversedByMap = useMemo(() => {
    const map = new Map<string, ProcurementReceiptDto>();
    for (const r of rows) {
      if (r.reversesReceiptId) map.set(r.reversesReceiptId, r);
    }
    return map;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (supplierFilter !== 'ALL' && r.supplierId !== supplierFilter) return false;
      if (fromDate && r.receivedOn < fromDate) return false;
      if (toDate && r.receivedOn > toDate) return false;
      if (!q) return true;
      return (
        r.number.toLowerCase().includes(q) ||
        r.supplierReference.toLowerCase().includes(q) ||
        supplierName(r.supplierId).toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, supplierFilter, fromDate, toDate, search, suppliers]);

  const submitReverse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('Enter a reason for reversing this delivery.');
      return;
    }
    setReverseError(null);
    setSaved(null);
    const reversed = await submit(
      `/api/v1/procurement/receipts/${reverseTarget.id}/reverse`,
      { reason: reverseReason.trim() },
      parseReceipt
    );
    if (!reversed) return;
    setSaved(`${reverseTarget.number} reversed by ${reversed.number}.`);
    setReverseTarget(null);
    setReverseReason('');
    setSelectedId(reverseTarget.id);
    list.reload();
  };

  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;
  const base = `/workspace/${session.departmentId}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Receiving ledger"
        description="Posted deliveries and their linked reversals."
        action={
          canCreate ? (
            <Link className="pg-btn" to={`${base}/receipts/new`}>
              <Plus size={16} aria-hidden="true" />
              <span>Record delivery</span>
            </Link>
          ) : undefined
        }
      />

      <Confirmation message={saved} />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search receipt, reference, supplier"
          searchLabel="Search deliveries"
          activeTab={statusFilter}
          onTabChange={setStatusFilter}
          totalCount={filtered.length}
          tabs={[
            { value: 'ALL', label: 'All', count: rows.length },
            {
              value: 'POSTED',
              label: 'Posted only',
              count: rows.filter((r) => r.status === 'POSTED').length,
            },
            {
              value: 'REVERSED',
              label: 'Reversed only',
              count: rows.filter((r) => r.status === 'REVERSED').length,
            },
          ]}
        >
          <label className="sr-only" htmlFor="del-supplier-filter">
            Supplier filter
          </label>
          <select
            id="del-supplier-filter"
            className="pg-select"
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
          >
            <option value="ALL">All suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="del-from-date">
            From date
          </label>
          <input
            id="del-from-date"
            type="date"
            className="pg-input"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <label className="sr-only" htmlFor="del-to-date">
            To date
          </label>
          <input
            id="del-to-date"
            type="date"
            className="pg-input"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </FilterBar>

        <ListState list={{ ...list, rows: filtered }} empty="No deliveries match these filters.">
          <div className="pg-list">
            {filtered.map((receipt) => {
              const chip = receipt.reversesReceiptId
                ? { label: 'Reversal', tone: 'muted' as const }
                : RECEIPT_STATUS[receipt.status];
              const summary = receipt.lines
                .map(
                  (l) => `${formatQuantity(l.quantity)} ${itemUom(l.itemId)} ${itemName(l.itemId)}`
                )
                .join(' · ');
              return (
                <div key={receipt.id} className="pg-row">
                  <button
                    type="button"
                    className="pg-row-btn"
                    style={{ flex: '1 1 220px', border: 0, background: 'transparent', padding: 0 }}
                    aria-label={`${receipt.number} · ${supplierName(receipt.supplierId)}`}
                    onClick={() => setSelectedId(receipt.id)}
                  >
                    <div className="pg-row-main">
                      <p className="pg-row-title">
                        <span className="pg-mono">{receipt.number}</span> ·{' '}
                        {supplierName(receipt.supplierId)}
                      </p>
                      <p className="pg-row-sub">
                        <span className="pg-mono">{receipt.receivedOn}</span> · {summary}
                      </p>
                    </div>
                  </button>
                  <div className="pg-row-meta">
                    <StatusChip tone={chip.tone} label={chip.label} />
                    <span className="pg-amount">
                      {formatMoney(receipt.totalAmount, receipt.currency)}
                    </span>
                    {canReverse && receipt.status === 'POSTED' && !receipt.reversesReceiptId ? (
                      <button
                        type="button"
                        className="pg-btn pg-btn-quiet"
                        disabled={!online}
                        aria-label={`Reverse ${receipt.number}`}
                        onClick={() => {
                          setReverseTarget(receipt);
                          setReverseReason('');
                          setReverseError(null);
                        }}
                      >
                        Reverse
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </ListState>
      </section>

      <DetailPanel
        open={!!selected}
        title={selected ? selected.number : ''}
        kicker={selected ? supplierName(selected.supplierId) : undefined}
        subtitle={
          selected ? `${selected.receivedOn} · Ref ${selected.supplierReference}` : undefined
        }
        onClose={() => setSelectedId(null)}
        footer={
          selected && canReverse && selected.status === 'POSTED' && !selected.reversesReceiptId ? (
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
              Reverse
            </button>
          ) : undefined
        }
      >
        {selected ? (
          <>
            <StatusChip
              tone={RECEIPT_STATUS[selected.status].tone}
              label={RECEIPT_STATUS[selected.status].label}
            />
            <dl className="pg-dl">
              <div>
                <dt>Total</dt>
                <dd className="pg-mono">{formatMoney(selected.totalAmount, selected.currency)}</dd>
              </div>
              {selected.notes ? (
                <div>
                  <dt>Notes</dt>
                  <dd>{selected.notes}</dd>
                </div>
              ) : null}
              {selected.reversalReason ? (
                <div>
                  <dt>Reversal reason</dt>
                  <dd>{selected.reversalReason}</dd>
                </div>
              ) : null}
            </dl>

            {selected.reversesReceiptId ? (
              <div>
                <p className="pg-summary-label">Reverses receipt</p>
                <button
                  type="button"
                  className="pg-btn pg-btn-quiet"
                  onClick={() => setSelectedId(selected.reversesReceiptId)}
                >
                  Open original receipt
                </button>
              </div>
            ) : null}

            {reversedByMap.has(selected.id) ? (
              <div>
                <p className="pg-summary-label">Reversed by</p>
                <button
                  type="button"
                  className="pg-btn pg-btn-quiet"
                  onClick={() => setSelectedId(reversedByMap.get(selected.id)!.id)}
                >
                  {reversedByMap.get(selected.id)!.number}
                </button>
              </div>
            ) : null}

            <table className="pg-table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th className="is-num">Quantity</th>
                  <th className="is-num">Unit cost</th>
                  <th className="is-num">Line total</th>
                </tr>
              </thead>
              <tbody>
                {selected.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{itemName(line.itemId)}</td>
                    <td className="is-num">{formatQuantity(line.quantity)}</td>
                    <td className="is-num">{formatMoney(line.unitCost, selected.currency)}</td>
                    <td className="is-num">{formatMoney(line.lineTotal, selected.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </DetailPanel>

      <DetailPanel
        open={!!reverseTarget}
        title={reverseTarget ? `Reverse ${reverseTarget.number}` : ''}
        subtitle="Posts a compensating reversal in the ledger. The original receipt stays immutable."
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
          <Problem message={reverseError ?? error} />
          <div className="pg-row-meta">
            <button type="submit" className="pg-btn pg-btn-danger" disabled={busy || !online}>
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
