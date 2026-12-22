/**
 * @file Disbursement: fulfil pushed orders and count stock. No money appears on these pages.
 */
import React, { useCallback, useState } from 'react';
import type { FulfillmentOrderDto } from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { formatQuantity, isQuantity, scaled } from '../../api/decimal';
import { parseFulfillmentOrder, parseStockCount } from '../../api/operations';
import { PackageCheck } from 'lucide-react';
import { PageTitle, Rx, SectionTitle, formatDate, formatTime } from './reception/parts';
import { ConfirmPanel } from './ConfirmPanel';
import { Confirmation, Field, ListState, Problem, SubmitButton } from './kit';
import { can, useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

export function FulfilmentBoard({ context }: { context: LiveContext }): React.ReactElement {
  const list = useList(context, '/api/v1/fulfillment/queue', parseFulfillmentOrder);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const [confirming, setConfirming] = useState<FulfillmentOrderDto | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const cancel = useCallback(() => setConfirming(null), []);
  const mayFulfil = can(context.session, 'fulfillment:complete');

  const fulfil = async () => {
    if (!confirming) return;
    setSaved(null);
    const order = confirming;
    setConfirming(null);
    const result = await submit(`/api/v1/orders/${order.id}/fulfill`, {}, parseFulfillmentOrder);
    if (result) setSaved(`${result.number} fulfilled.`);
    list.reload();
  };

  return (
    <Rx>
      <PageTitle title="Orders to fulfil" />
      <Confirmation message={saved} />
      <Problem message={error} />
      {!online && <p className="muted">You're offline. Reconnect to fulfil orders.</p>}
      {confirming && (
        <ConfirmPanel
          title={`Fulfil ${confirming.number}`}
          confirmLabel="Confirm"
          onConfirm={fulfil}
          onCancel={cancel}
        >
          <p>Stock will be reduced. Check the goods have been handed over.</p>
        </ConfirmPanel>
      )}
      <ListState list={list} empty="No orders are waiting.">
        <p className="muted queue-note">
          {list.rows?.length} {list.rows?.length === 1 ? 'order' : 'orders'} waiting, oldest first.
        </p>
        <div className="card-grid">
          {list.rows?.map((order) => (
            <section key={order.id} className="panel padded fulfil-card" aria-label={order.number}>
              <SectionTitle title={order.number}>
                <span className="muted mono">
                  {formatDate(order.pushedAt)} · {formatTime(order.pushedAt)}
                </span>
              </SectionTitle>
              <p className="fulfil-customer">{order.customerName ?? 'Walk-in customer'}</p>
              <ul className="fulfil-items">
                {order.items.map((item) => (
                  <li key={item.itemId}>
                    {formatQuantity(item.quantity)} {item.name}
                  </li>
                ))}
              </ul>
              {mayFulfil && (
                <button
                  className="button primary wide"
                  disabled={busy || !online}
                  aria-label={`Mark ${order.number} fulfilled`}
                  onClick={() => setConfirming(order)}
                >
                  <PackageCheck size={18} aria-hidden="true" />
                  Mark fulfilled
                </button>
              )}
            </section>
          ))}
        </div>
      </ListState>
    </Rx>
  );
}

type Counts = Record<string, string>;
const emptyCounts = (): Counts => ({});
const isCounts = (value: unknown): value is Counts =>
  !!value && typeof value === 'object' && Object.values(value).every((v) => typeof v === 'string');

export function StockCountPage({
  context,
  items,
}: {
  context: LiveContext;
  items: CatalogItem[];
}): React.ReactElement {
  const [counts, setCounts, clear] = useDraft(context.session, 'count', emptyCounts, isCounts);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const lines = items
      .filter((i) => counts[i.id]?.trim())
      .map((i) => ({ item: i, value: counts[i.id]!.trim() }));
    if (!lines.length) return setError('Count at least one item.');
    const bad = lines.find((l) => !isQuantity(l.value, l.item.uom, { allowZero: true }));
    if (bad) return setError(`The count for ${bad.item.name} is not valid.`);
    const result = await submit(
      '/api/v1/inventory/counts',
      {
        departmentId: context.session.departmentId,
        lines: lines.map((l) => ({ itemId: l.item.id, countedQuantity: l.value })),
      },
      parseStockCount
    );
    if (!result) return;
    clear();
    const differences = result.lines
      .filter((l) => scaled(l.varianceQuantity) !== 0n)
      .map(
        (l) =>
          `${items.find((i) => i.id === l.itemId)?.name ?? 'Item'} ${formatQuantity(l.varianceQuantity)}`
      );
    setSaved(
      `${result.number} recorded. ${differences.length ? `Differences: ${differences.join(', ')}.` : 'Everything matches.'}`
    );
  };

  const counted = Object.entries(counts).filter(
    ([id, value]) => value.trim() && items.some((i) => i.id === id)
  ).length;

  return (
    <Rx>
      <PageTitle title="Stock count" />
      <Confirmation message={saved} />
      <form className="split" onSubmit={onSubmit} noValidate>
        <section className="panel padded" aria-label="Items to count">
          <SectionTitle title="Count what is on the shelf" />
          <p className="muted">Leave items you did not count blank.</p>
          {items.length === 0 && <p className="empty left">No products are available to count.</p>}
          <div className="count-list">
            {items.map((item) => (
              <div className="count-row" key={item.id}>
                <Field label={`${item.name} (${item.uom})`}>
                  {(id) => (
                    <input
                      id={id}
                      inputMode={item.uom === 'EACH' ? 'numeric' : 'decimal'}
                      value={counts[item.id] ?? ''}
                      onChange={(e) => setCounts((c) => ({ ...c, [item.id]: e.target.value }))}
                    />
                  )}
                </Field>
              </div>
            ))}
          </div>
        </section>
        <aside className="panel padded sticky stack">
          <SectionTitle title="Summary" />
          <p>
            <strong className="mono">{counted}</strong> of {items.length} items counted
          </p>
          <Problem message={error} />
          <SubmitButton busy={busy} online={online}>
            Record count
          </SubmitButton>
        </aside>
      </form>
    </Rx>
  );
}
