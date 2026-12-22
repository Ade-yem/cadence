/**
 * @file Reception overview: what needs doing now (orders to send to Dispatch, the shift), the
 * shift's running figures and the latest orders. Every figure comes from recorded orders and the
 * current shift; nothing is estimated.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CircleCheck, Clock3, Plus, Send } from 'lucide-react';
import type { ShiftDto } from '@repo/shared';
import { formatMoney } from '../../../api/decimal';
import { parseOrder, parseShift } from '../../../api/operations';
import { Problem } from '../kit';
import { can, useList, type LiveContext } from '../kit-hooks';
import { handoverPhase, queuedForDispatch, shiftTotals } from './model';
import { OrderTable, PageTitle, Rx, SectionTitle } from './parts';

const greeting = (now: Date) =>
  now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';

const isToday = (iso: string, now: Date) => new Date(iso).toDateString() === now.toDateString();

const PHASE_COPY = {
  open: 'Open',
  'awaiting-incoming': 'Awaiting acceptance',
  'needs-review': 'Needs review',
  closed: 'Closed',
} as const;

export function OverviewPage({
  context,
  currency,
}: {
  context: LiveContext;
  currency: string;
}): React.ReactElement {
  const { api, scope, session } = context;
  const base = `/workspace/${session.departmentId}`;
  const [now] = useState(() => new Date());
  const orders = useList(context, '/api/v1/orders', parseOrder);
  const canCreate = can(session, 'orders:create');
  const readsShift = can(session, 'shifts:read');
  const [shift, setShift] = useState<ShiftDto | null | undefined>(undefined);

  useEffect(() => {
    if (!readsShift) return;
    const controller = new AbortController();
    api
      .request(`/api/v1/shifts/current?departmentId=${session.departmentId}`, {
        scope,
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) setShift(res ? parseShift(res) : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setShift(null);
      });
    return () => controller.abort();
  }, [api, scope, readsShift, session.departmentId]);

  const all = useMemo(() => orders.rows ?? [], [orders.rows]);
  const today = useMemo(() => all.filter((o) => isToday(o.createdAt, now)), [all, now]);
  const waiting = queuedForDispatch(all);
  const totals = shift ? shiftTotals(all, [], shift.openedAt) : null;
  const loaded = orders.rows !== null;
  const money = (value: string) => formatMoney(value, currency);

  const stats: [string, string, string][] = [
    ['Orders today', loaded ? String(today.length) : '…', 'Taken at Reception'],
    ['Ready for Dispatch', loaded ? String(waiting.length) : '…', 'Waiting to be sent'],
  ];
  if (totals) {
    stats.push(['Cash this shift', money(totals.cash), 'Received at the counter']);
    stats.push(['Transfers this shift', money(totals.transfers), 'Received in the bank']);
  }

  return (
    <Rx>
      <PageTitle title={`${greeting(now)}, ${session.displayName}`}>
        {canCreate && (
          <Link className="button primary" to={`${base}/orders/new`}>
            <Plus size={18} />
            New order
          </Link>
        )}
      </PageTitle>
      <Problem message={orders.error} />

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
        <section className="panel padded" aria-labelledby="rx-attention">
          <SectionTitle title="Needs your attention" />
          <span id="rx-attention" className="sr-only">
            Needs your attention
          </span>
          {waiting.length === 0 ? (
            <div className="clear">
              <CircleCheck size={22} aria-hidden="true" />
              <div>
                <strong>Nothing is waiting</strong>
                <p>Orders ready to send to Dispatch will show up here.</p>
              </div>
            </div>
          ) : (
            <div className="queue">
              <span className="queue-icon">
                <Send size={20} />
              </span>
              <strong>
                {waiting.length} {waiting.length === 1 ? 'order is' : 'orders are'} ready to send to
                Dispatch
              </strong>
              <Link className="link-button" to={`${base}/records`}>
                View orders
                <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </section>

        <section className="panel padded" aria-label="Shift">
          <SectionTitle title="Shift" />
          <div className="clear">
            <Clock3 size={22} aria-hidden="true" />
            {!readsShift ? (
              <div>
                <strong>Shift tracking</strong>
                <p>Shift details are available to shift staff.</p>
              </div>
            ) : shift === undefined ? (
              <div>
                <strong>Loading shift…</strong>
              </div>
            ) : shift ? (
              <div>
                <strong>Shift {PHASE_COPY[handoverPhase(shift)].toLowerCase()}</strong>
                <p>
                  Opened by {shift.openedByName} at{' '}
                  {new Date(shift.openedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  . <Link to={`${base}/shift`}>Open handover</Link>
                </p>
              </div>
            ) : (
              <div>
                <strong>No open shift</strong>
                <p>
                  <Link to={`${base}/shift`}>Open a shift</Link> before taking payments.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="panel order-panel" aria-label="Recent orders">
        <div className="padded">
          <SectionTitle title="Recent orders">
            <Link className="link-button" to={`${base}/records`}>
              All orders
              <ArrowRight size={16} />
            </Link>
          </SectionTitle>
        </div>
        {all.length === 0 ? (
          <p className="empty">{loaded ? 'No orders yet.' : 'Loading orders…'}</p>
        ) : (
          <OrderTable orders={all.slice(0, 6)} hrefFor={(o) => `${base}/records/${o.id}`} />
        )}
      </section>
    </Rx>
  );
}
