/**
 * @file Reception orders: the shift's orders with stage filters, search and the dispatch queue.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Plus, Send } from 'lucide-react';
import { parseOrder } from '../../../api/operations';
import { ListState, Problem } from '../kit';
import { can, useList, type LiveContext } from '../kit-hooks';
import {
  ORDER_FILTERS,
  filterOrders,
  isOpenAtReception,
  queuedForDispatch,
  type OrderFilter,
} from './model';
import { OrderTable, PageTitle, Rx, SearchField } from './parts';

const sameLocalDay = (iso: string, now: Date) => {
  const date = new Date(iso);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
};

export function OrdersPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const list = useList(context, '/api/v1/orders', parseOrder);
  const [filter, setFilter] = useState<OrderFilter>('All orders');
  const [query, setQuery] = useState('');
  const canCreate = can(session, 'orders:create');

  // Today's orders, plus anything from earlier that Reception still has to deal with.
  const orders = useMemo(() => {
    const now = new Date();
    return (list.rows ?? []).filter(
      (order) => sameLocalDay(order.createdAt, now) || isOpenAtReception(order)
    );
  }, [list.rows]);
  const waiting = queuedForDispatch(orders);
  const visible = filterOrders(orders, filter, query);

  return (
    <Rx>
      <PageTitle title="Orders">
        {canCreate && (
          <Link className="button primary" to={`${base}/orders/new`}>
            <Plus size={18} />
            New order
          </Link>
        )}
      </PageTitle>
      {waiting.length > 0 && (
        <div className="queue">
          <span className="queue-icon">
            <Send size={20} />
          </span>
          <strong>
            {waiting.length} {waiting.length === 1 ? 'order ready' : 'orders ready'} to send to
            Dispatch
          </strong>
          <button className="link-button" onClick={() => setFilter('Awaiting dispatch')}>
            View orders
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      <Problem message={list.error} />
      <ListState list={{ ...list, error: null }} empty="No orders yet.">
        <section className="panel order-panel" aria-label="Orders for the current shift">
          <div className="table-toolbar">
            <div className="filters" role="group" aria-label="Filter orders">
              {ORDER_FILTERS.map((label) => (
                <button
                  key={label}
                  aria-pressed={filter === label}
                  onClick={() => setFilter(label)}
                >
                  {label}
                </button>
              ))}
            </div>
            <SearchField
              label="Search orders"
              placeholder="Order ID or customer"
              value={query}
              onChange={setQuery}
            />
          </div>
          <OrderTable orders={visible} hrefFor={(order) => `${base}/records/${order.id}`} />
          {visible.length === 0 && <p className="empty">No orders match this view.</p>}
          <div className="table-footer">
            {visible.length} {visible.length === 1 ? 'order' : 'orders'}
            {session.departmentName ? ` · ${session.departmentName}` : ''}
          </div>
        </section>
      </ListState>
    </Rx>
  );
}
