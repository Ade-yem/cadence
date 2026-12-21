/**
 * @file Disbursement: fulfil pushed orders and count stock. No money appears on these pages.
 */
import React, { useCallback, useState } from 'react';
import type { FulfillmentOrderDto } from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { formatQuantity, isQuantity, scaled } from '../../api/decimal';
import { parseFulfillmentOrder, parseStockCount } from '../../api/operations';
import { StaffHeading } from '../StaffPages';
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
    <>
      <StaffHeading
        title="Orders to fulfil"
        description="Orders Reception has sent to you, oldest first."
      />
      <Confirmation message={saved} />
      <Problem message={error} />
      {!online && <p className="sw-muted">You're offline. Reconnect to fulfil orders.</p>}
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
        {list.rows?.map((order) => (
          <section key={order.id} className="sw-panel sw-detail">
            <h2>{order.number}</h2>
            <p>{order.customerName ?? 'Walk-in customer'}</p>
            <ul>
              {order.items.map((item) => (
                <li key={item.itemId}>
                  {formatQuantity(item.quantity)} {item.name}
                </li>
              ))}
            </ul>
            {mayFulfil && (
              <button
                className="sw-primary"
                disabled={busy || !online}
                aria-label={`Mark ${order.number} fulfilled`}
                onClick={() => setConfirming(order)}
              >
                Mark fulfilled
              </button>
            )}
          </section>
        ))}
      </ListState>
    </>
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

  return (
    <>
      <StaffHeading
        title="Stock count"
        description="Count what is on the shelf. Leave items you did not count blank."
      />
      <Confirmation message={saved} />
      <form className="sw-panel sw-detail" onSubmit={onSubmit} noValidate>
        {items.length === 0 && <p>No products are available to count.</p>}
        {items.map((item) => (
          <Field key={item.id} label={`${item.name} (${item.uom})`}>
            {(id) => (
              <input
                id={id}
                inputMode={item.uom === 'EACH' ? 'numeric' : 'decimal'}
                value={counts[item.id] ?? ''}
                onChange={(e) => setCounts((c) => ({ ...c, [item.id]: e.target.value }))}
              />
            )}
          </Field>
        ))}
        <Problem message={error} />
        <SubmitButton busy={busy} online={online}>
          Record count
        </SubmitButton>
      </form>
    </>
  );
}
