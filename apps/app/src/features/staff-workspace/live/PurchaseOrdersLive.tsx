/**
 * @file Manager workspace Purchase Orders: list, raise PO, detail panel, receive delivery link, and cancel.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { PurchaseOrderDto } from '@repo/shared';
import {
  formatMoney,
  formatQuantity,
  isAmount,
  isQuantity,
  scaled,
  unscaled,
} from '../../api/decimal';
import { parsePurchaseOrder } from '../../api/operations';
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
import { can, useOnline, usePagedList, useSubmit, type LiveContext } from './kit-hooks';

const PO_STATUS: Record<PurchaseOrderDto['status'], { label: string; tone: ChipTone }> = {
  OPEN: { label: 'Open', tone: 'pending' },
  PARTIALLY_RECEIVED: { label: 'Part-received', tone: 'pending' },
  RECEIVED: { label: 'Received', tone: 'posted' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
};

interface PoLineDraft {
  itemId: string;
  quantity: string;
  expectedUnitCost: string;
}

const emptyLine = (): PoLineDraft => ({ itemId: '', quantity: '', expectedUnitCost: '' });

export function PurchaseOrdersPage({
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
  const canCancel = can(session, 'procurement:po:cancel');
  const online = useOnline();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const list = usePagedList(context, '/api/v1/procurement/purchase-orders', parsePurchaseOrder, {
    page,
    pageSize: 25,
    params: {
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      ...(supplierFilter !== 'ALL' ? { supplierId: supplierFilter } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
    },
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PurchaseOrderDto | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [expectedOn, setExpectedOn] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PoLineDraft[]>([emptyLine()]);
  const [saved, setSaved] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<PurchaseOrderDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const creator = useSubmit(context);
  const canceller = useSubmit(context);

  const rawItems = useMemo(
    () => items.filter((i) => i.itemType === 'RAW_MATERIAL' && i.status === 'ACTIVE'),
    [items]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.status === 'ACTIVE'),
    [suppliers]
  );

  const itemName = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const supplierName = (id: string) => suppliers.find((s) => s.id === id)?.name ?? id;

  const openDetail = async (po: PurchaseOrderDto) => {
    setSelectedId(po.id);
    setDetail(po);
    try {
      const full = parsePurchaseOrder(
        await context.api.request(`/api/v1/procurement/purchase-orders/${po.id}`, {
          scope: context.scope,
        })
      );
      setDetail(full);
    } catch {
      /* Keep list summary if detail refresh fails. */
    }
  };

  const poTotal = (po: PurchaseOrderDto) => {
    let sum = 0n;
    for (const l of po.lines) {
      sum += (scaled(l.orderedQuantity) * scaled(l.expectedUnitCost)) / 10_000n;
    }
    return formatMoney(unscaled(sum), po.currency);
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    if (!supplierId) return creator.setError('Choose a supplier.');
    const seen = new Set<string>();
    for (const [i, l] of lines.entries()) {
      const item = items.find((x) => x.id === l.itemId);
      if (!item) return creator.setError(`Choose the material on line ${i + 1}.`);
      if (seen.has(item.id)) return creator.setError(`${item.name} appears twice.`);
      seen.add(item.id);
      if (!isQuantity(l.quantity.trim(), item.uom))
        return creator.setError(`Enter a valid quantity for ${item.name}.`);
      if (!isAmount(l.expectedUnitCost.trim(), { allowZero: true }))
        return creator.setError(`Enter an expected unit cost for ${item.name}.`);
    }
    const created = await creator.submit(
      '/api/v1/procurement/purchase-orders',
      {
        supplierId,
        departmentId: session.departmentId,
        ...(expectedOn ? { expectedOn } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        lines: lines.map((l) => ({
          itemId: l.itemId,
          quantity: l.quantity.trim(),
          expectedUnitCost: l.expectedUnitCost.trim(),
        })),
      },
      parsePurchaseOrder
    );
    if (!created) return;
    setCreateOpen(false);
    setSupplierId('');
    setExpectedOn('');
    setNotes('');
    setLines([emptyLine()]);
    setSaved(`${created.number} raised.`);
    list.reload();
  };

  const submitCancel = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      setCancelError('Enter a reason for cancelling this purchase order.');
      return;
    }
    setCancelError(null);
    const updated = await canceller.submit(
      `/api/v1/procurement/purchase-orders/${cancelTarget.id}/cancel`,
      { reason: cancelReason.trim(), expectedVersion: cancelTarget.version },
      parsePurchaseOrder
    );
    if (!updated) return;
    setSaved(`${updated.number} cancelled.`);
    setCancelTarget(null);
    setCancelReason('');
    setDetail(updated);
    list.reload();
  };

  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;
  const base = `/workspace/${session.departmentId}`;
  const rows = list.rows ?? [];
  const active = detail ?? rows.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Purchase orders"
        description="Orders raised to suppliers and their delivery progress."
        action={
          canCreate ? (
            <button type="button" className="pg-btn" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>Raise PO</span>
            </button>
          ) : undefined
        }
      />

      <Confirmation message={saved} />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search PO number or supplier"
          searchLabel="Search purchase orders"
          activeTab={statusFilter}
          onTabChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          totalCount={list.pageInfo?.totalRecords ?? rows.length}
          tabs={[
            { value: 'ALL', label: 'All' },
            { value: 'OPEN', label: 'Open' },
            { value: 'PARTIALLY_RECEIVED', label: 'Part-received' },
            { value: 'RECEIVED', label: 'Received' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ]}
        >
          <label className="sr-only" htmlFor="po-supplier-filter">
            Supplier filter
          </label>
          <select
            id="po-supplier-filter"
            className="pg-select"
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </FilterBar>

        <ListState list={list} empty="No purchase orders match these filters.">
          <div className="pg-list">
            {rows.map((po) => {
              const chip = PO_STATUS[po.status];
              return (
                <button
                  key={po.id}
                  type="button"
                  className="pg-row pg-row-btn"
                  aria-label={`${po.number} · ${supplierName(po.supplierId)}`}
                  onClick={() => void openDetail(po)}
                >
                  <div className="pg-row-main">
                    <p className="pg-row-title">
                      <span className="pg-mono">{po.number}</span> · {supplierName(po.supplierId)}
                    </p>
                    <p className="pg-row-sub">
                      {po.expectedOn ? `Due ${po.expectedOn}` : 'No due date'} · {po.lines.length}{' '}
                      {po.lines.length === 1 ? 'line' : 'lines'}
                    </p>
                  </div>
                  <div className="pg-row-meta">
                    <StatusChip tone={chip.tone} label={chip.label} />
                    <span className="pg-amount">{poTotal(po)}</span>
                  </div>
                </button>
              );
            })}
          </div>
          {list.pageInfo && list.pageInfo.totalPages > 1 ? (
            <div className="pg-pagination">
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pg-mono">
                Page {list.pageInfo.page} of {list.pageInfo.totalPages}
              </span>
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={page >= list.pageInfo.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </ListState>
      </section>

      <DetailPanel
        open={active !== null}
        title={active ? active.number : ''}
        kicker={active ? supplierName(active.supplierId) : undefined}
        subtitle={active?.expectedOn ? `Expected ${active.expectedOn}` : undefined}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
        }}
        footer={
          active ? (
            <>
              {canCancel &&
              active.status === 'OPEN' &&
              active.lines.every((l) => scaled(l.receivedQuantity) === 0n) ? (
                <button
                  type="button"
                  className="pg-btn pg-btn-danger"
                  disabled={!online}
                  onClick={() => {
                    setCancelTarget(active);
                    setCancelReason('');
                    setCancelError(null);
                  }}
                >
                  Cancel PO
                </button>
              ) : null}
              {canCreate && (active.status === 'OPEN' || active.status === 'PARTIALLY_RECEIVED') ? (
                <Link className="pg-btn" to={`${base}/receipts/new?po=${active.id}`}>
                  Receive delivery
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      >
        {active ? (
          <>
            <StatusChip
              tone={PO_STATUS[active.status].tone}
              label={PO_STATUS[active.status].label}
            />
            {active.cancelReason ? (
              <p className="pg-banner is-info">Cancelled: {active.cancelReason}</p>
            ) : null}
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th className="is-num">Ordered</th>
                  <th className="is-num">Received</th>
                  <th className="is-num">Expected cost</th>
                </tr>
              </thead>
              <tbody>
                {active.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{itemName(line.itemId)}</td>
                    <td className="is-num">{formatQuantity(line.orderedQuantity)}</td>
                    <td className="is-num">{formatQuantity(line.receivedQuantity)}</td>
                    <td className="is-num">
                      {formatMoney(line.expectedUnitCost, active.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {active.receipts && active.receipts.length > 0 ? (
              <div className="pg-wrap" style={{ gap: '8px' }}>
                <h3 className="pg-card-title">Linked deliveries</h3>
                {active.receipts.map((r) => (
                  <div key={r.id} className="pg-row">
                    <div>
                      <p className="pg-row-title pg-mono">{r.number}</p>
                      <p className="pg-row-sub pg-mono">{r.receivedOn}</p>
                    </div>
                    <span className="pg-amount">{formatMoney(r.totalAmount, r.currency)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </DetailPanel>

      <DetailPanel
        open={createOpen}
        title="Raise purchase order"
        kicker={kicker}
        onClose={() => setCreateOpen(false)}
      >
        <form className="pg-wrap" onSubmit={submitCreate} noValidate>
          <Field label="Supplier">
            {(id) => (
              <select
                id={id}
                className="pg-select"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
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
          <Field label="Expected date (optional)">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                type="date"
                value={expectedOn}
                onChange={(e) => setExpectedOn(e.target.value)}
              />
            )}
          </Field>
          <Field label="Notes (optional)">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </Field>

          {lines.map((line, index) => (
            <fieldset key={index} className="pg-card" style={{ padding: '14px' }}>
              <legend className="pg-mono">Line {index + 1}</legend>
              <div className="pg-wrap" style={{ gap: '10px' }}>
                <Field label={`Material ${index + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      className="pg-select"
                      value={line.itemId}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === index ? { ...l, itemId: e.target.value } : l))
                        )
                      }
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
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l))
                        )
                      }
                    />
                  )}
                </Field>
                <Field label={`Expected unit cost ${index + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      className="pg-input"
                      inputMode="decimal"
                      value={line.expectedUnitCost}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === index ? { ...l, expectedUnitCost: e.target.value } : l
                          )
                        )
                      }
                    />
                  )}
                </Field>
                {lines.length > 1 ? (
                  <button
                    type="button"
                    className="pg-btn pg-btn-quiet"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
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
              onClick={() => setLines((prev) => [...prev, emptyLine()])}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add line</span>
            </button>
          </div>
          <Problem message={creator.error} />
          <SubmitButton busy={creator.busy} online={online}>
            Raise purchase order
          </SubmitButton>
        </form>
      </DetailPanel>

      <DetailPanel
        open={cancelTarget !== null}
        title={cancelTarget ? `Cancel ${cancelTarget.number}` : ''}
        subtitle="Provide a reason. Cancelled purchase orders cannot be reopened."
        onClose={() => setCancelTarget(null)}
      >
        <form className="pg-wrap" onSubmit={submitCancel} noValidate>
          <Field label="Cancellation reason">
            {(id) => (
              <input
                id={id}
                className="pg-input"
                autoFocus
                maxLength={500}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            )}
          </Field>
          <Problem message={cancelError ?? canceller.error} />
          <div className="pg-row-meta">
            <button
              type="submit"
              className="pg-btn pg-btn-danger"
              disabled={canceller.busy || !online}
            >
              Confirm cancel
            </button>
            <button
              type="button"
              className="pg-btn pg-btn-quiet"
              onClick={() => setCancelTarget(null)}
            >
              Back
            </button>
          </div>
        </form>
      </DetailPanel>
    </div>
  );
}
