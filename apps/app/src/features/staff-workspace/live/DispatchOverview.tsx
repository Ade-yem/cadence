/**
 * @file Dispatch overview: what Production has sent to count and what Reception has sent to pack.
 * Quantities only; nothing on this page carries money.
 */
import React, { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CircleCheck, PackageCheck, Truck } from 'lucide-react';
import { parseFulfillmentOrder, parsePendingTransfer } from '../../api/operations';
import { Problem } from './kit';
import { can, useList, type LiveContext } from './kit-hooks';
import { PageTitle, Rx, SectionTitle, formatTime } from './reception/parts';

const greeting = (now: Date) =>
  now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';

export function DispatchOverview({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const [now] = useState(() => new Date());
  const readsTransfers = can(session, 'transfer:read');
  const readsOrders = can(session, 'fulfillment:read');
  const transfers = useList(
    context,
    '/api/v1/transfers/pending',
    parsePendingTransfer,
    readsTransfers
  );
  const orders = useList(context, '/api/v1/fulfillment/queue', parseFulfillmentOrder, readsOrders);
  const waitingTransfers = transfers.rows ?? [];
  const waitingOrders = orders.rows ?? [];

  const stats: [string, string, string][] = [];
  if (readsTransfers)
    stats.push([
      'Incoming to count',
      transfers.rows ? String(waitingTransfers.length) : '…',
      'Sent by Production',
    ]);
  if (readsOrders)
    stats.push([
      'Orders to fulfil',
      orders.rows ? String(waitingOrders.length) : '…',
      'Sent by Reception',
    ]);

  return (
    <Rx>
      <PageTitle title={`${greeting(now)}, ${session.displayName}`} />
      <Problem message={transfers.error ?? orders.error} />
      <section className="stats" aria-label="Today at a glance">
        {stats.map(([label, value, note]) => (
          <div className="stat" key={label}>
            <p className="stat-label">{label}</p>
            <strong className="stat-value mono">{value}</strong>
            <p className="stat-note">{note}</p>
          </div>
        ))}
      </section>

      <div className="split">
        {readsTransfers && (
          <section className="panel padded" aria-label="Incoming stock">
            <SectionTitle title="Incoming stock">
              <Link className="link-button" to={`${base}/transfers`}>
                Count stock <ArrowRight size={16} />
              </Link>
            </SectionTitle>
            {waitingTransfers.length === 0 ? (
              <div className="clear">
                <CircleCheck size={22} aria-hidden="true" />
                <div>
                  <strong>Nothing is waiting to be counted</strong>
                  <p>Batches from Production will show up here.</p>
                </div>
              </div>
            ) : (
              <ul className="fulfil-items">
                {waitingTransfers.slice(0, 5).map((t) => (
                  <li key={t.id}>
                    <Truck size={16} aria-hidden="true" /> <span className="mono">{t.number}</span>{' '}
                    <span className="muted">
                      · {t.lines.length} items · {formatTime(t.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {readsOrders && (
          <section className="panel padded" aria-label="Orders waiting">
            <SectionTitle title="Orders waiting">
              <Link className="link-button" to={`${base}/fulfilment`}>
                Fulfil orders <ArrowRight size={16} />
              </Link>
            </SectionTitle>
            {waitingOrders.length === 0 ? (
              <div className="clear">
                <CircleCheck size={22} aria-hidden="true" />
                <div>
                  <strong>No orders are waiting</strong>
                  <p>Orders Reception sends will show up here.</p>
                </div>
              </div>
            ) : (
              <ul className="fulfil-items">
                {waitingOrders.slice(0, 5).map((o) => (
                  <li key={o.id}>
                    <PackageCheck size={16} aria-hidden="true" />{' '}
                    <span className="mono">{o.number}</span>{' '}
                    <span className="muted">· {o.customerName ?? 'Walk-in customer'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </Rx>
  );
}
