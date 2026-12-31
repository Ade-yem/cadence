/**
 * @file Reception overview: what should be in the drawer, what is waiting, and today's orders.
 */
import React, { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import type { OrderDto } from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import {
  BalanceLine,
  Button,
  ButtonLink,
  DataTable,
  EmptyMessage,
  Notice,
  PageHeader,
  Panel,
  WorkList,
  type WorkItem,
} from '@repo/ui/kit';
import { formatMoney, scaled, unscaled } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { can, usePagedList, useResource, type LiveContext } from '../kit-hooks';
import { AvailableDrawer } from './AvailableDrawer';
import { CashOutDrawer } from './CashOutDrawer';
import { parseMembership, plural, startOfDay, useShift, greeting, longDay } from '../common';
import { assignedText, useMySlot } from '../slots';
import { ORDER_COLUMNS } from './common';
import {
  ORDER_TABS,
  customerLabel,
  handoverPhase,
  handoverRole,
  itemsText,
  toRecord,
} from './model';

const statusesOf = (tab: string) => [...ORDER_TABS.find((t) => t.value === tab)!.status!];
const READY = { status: statusesOf('ready') };
const UNPAID = { status: statusesOf('unpaid') };

export function OverviewPage({
  context,
  items,
}: {
  context: LiveContext;
  items: CatalogItem[];
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const [now] = useState(() => new Date());
  const [today] = useState(() => ({ from: startOfDay() }));
  const [drawer, setDrawer] = useState<'available' | 'cash' | null>(null);
  const seesOrders = can(session, 'orders:read');
  const {
    shift,
    cash,
    settled,
    allowed,
    error: shiftError,
    reload,
  } = useShift(context, { drawer: true });
  const phase = shift && handoverPhase(shift);
  const slot = useMySlot(context, settled && !shift);
  const membership = useResource(
    context,
    '/api/v1/me',
    parseMembership,
    phase === 'awaiting-incoming'
  );
  const query = { pageSize: 1, enabled: seesOrders };
  const ready = usePagedList(context, '/api/v1/orders', parseOrder, { ...query, params: READY });
  const unpaid = usePagedList(context, '/api/v1/orders', parseOrder, { ...query, params: UNPAID });
  const orders = usePagedList(context, '/api/v1/orders', parseOrder, {
    pageSize: 5,
    enabled: seesOrders,
    params: today,
  });

  const work: WorkItem[] = [];
  if (
    phase === 'awaiting-incoming' &&
    membership.settled &&
    handoverRole(shift!, session.displayName, membership.data) === 'incoming' &&
    can(session, 'shifts:seal')
  )
    work.push({
      id: 'handover',
      title: `${shift!.openedByName} is handing over the drawer`,
      detail: 'Count it yourself, then accept it.',
      action: <ButtonLink to={`${base}/shift`}>Count drawer</ButtonLink>,
    });
  if (phase === 'needs-review')
    work.push({
      id: 'recount',
      title: 'The drawer needs counting again',
      detail: 'The next lead reported a problem with it.',
      action: <ButtonLink to={`${base}/shift`}>Count drawer</ButtonLink>,
    });
  const waiting = (
    list: typeof ready,
    tab: string,
    title: (count: number) => string,
    detail: (order: OrderDto) => string,
    action: string
  ) => {
    const count = list.pageInfo?.totalRecords ?? 0;
    const first = list.rows?.[0];
    if (!count || !first) return;
    work.push({
      id: tab,
      title: title(count),
      detail: count === 1 ? detail(first) : `Latest: ${detail(first)}`,
      action: (
        <ButtonLink to={count === 1 ? `${base}/records/${first.id}` : `${base}/records?tab=${tab}`}>
          {count === 1 ? action : 'See all'}
        </ButtonLink>
      ),
    });
  };
  waiting(
    ready,
    'ready',
    (count) => `${plural(count, 'order')} to send to Dispatch`,
    (order) => `${order.number}, ${customerLabel(order)}, ${itemsText(order)}`,
    'Review'
  );
  waiting(
    unpaid,
    'unpaid',
    (count) => `${plural(count, 'order')} awaiting payment`,
    (order) =>
      `${order.number}, ${customerLabel(order)}, ${formatMoney(toRecord(order), order.currency)}`,
    'Take payment'
  );
  const workError = ready.error ?? unpaid.error;
  const workLoading = seesOrders && !workError && (ready.loading || unpaid.loading);
  const money = (amount: string) => formatMoney(amount, cash?.currency);

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${session.displayName}`}
        description={longDay(now)}
        actions={
          <>
            {can(session, 'inventory:availability:read') && (
              <Button onClick={() => setDrawer('available')}>See what’s available</Button>
            )}
            {cash &&
              (phase === 'open' || phase === 'needs-review') &&
              can(session, 'expenses:create') && (
                <Button onClick={() => setDrawer('cash')}>Record cash taken out</Button>
              )}
            {can(session, 'orders:create') && (
              <ButtonLink to={`${base}/orders/new`} tone="primary" icon={<Plus size={18} />}>
                New order
              </ButtonLink>
            )}
          </>
        }
      />
      {shiftError ? (
        <Notice
          tone="problem"
          title="Couldn’t load the shift"
          action={<Button onClick={reload}>Try again</Button>}
        >
          {shiftError}
        </Notice>
      ) : cash ? (
        <BalanceLine
          parts={[
            { label: 'Opening float', value: money(cash.openingFloat) },
            {
              label: 'Cash taken',
              value: money(unscaled(scaled(cash.sales) + scaled(cash.repayments))),
              sign: '+',
            },
            { label: 'Cash paid out', value: money(cash.paidOut), sign: '−' },
            {
              label: 'Should be in the drawer',
              value: money(cash.expected),
              sign: '=',
              kind: 'total',
            },
          ]}
        />
      ) : (
        allowed &&
        settled &&
        !shift && (
          <Notice
            tone="waiting"
            title="No shift is open"
            action={
              can(session, 'shifts:open') && (
                <ButtonLink to={`${base}/shift`}>Open shift</ButtonLink>
              )
            }
          >
            {slot && `${assignedText(slot)} `}
            Open one before you take a payment, so the cash is counted against your name.
          </Notice>
        )
      )}
      <Panel title="Waiting for you">
        {workError ? (
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load what is waiting"
              action={
                <Button
                  onClick={() => {
                    ready.reload();
                    unpaid.reload();
                  }}
                >
                  Try again
                </Button>
              }
            >
              {workError}
            </EmptyMessage>
          </div>
        ) : work.length ? (
          <WorkList items={work} />
        ) : workLoading ? (
          <p role="status" className="cd-pad">
            Checking what is waiting…
          </p>
        ) : (
          <EmptyMessage title="Nothing is waiting">
            Paid orders to send and unpaid orders to settle appear here.
          </EmptyMessage>
        )}
      </Panel>
      {seesOrders && (
        <Panel title="Today’s orders" aside={<Link to={`${base}/records`}>All orders</Link>}>
          <DataTable
            label="Today’s orders"
            columns={ORDER_COLUMNS}
            rows={orders.rows}
            rowKey={(order) => order.id}
            rowLink={(order) => `${base}/records/${order.id}`}
            error={orders.error}
            onRetry={orders.reload}
            empty={{ title: 'No orders yet today', text: 'Orders you take will be listed here.' }}
          />
        </Panel>
      )}
      {drawer === 'available' && (
        <AvailableDrawer context={context} items={items} onClose={() => setDrawer(null)} />
      )}
      {drawer === 'cash' && cash && (
        <CashOutDrawer
          context={context}
          cash={cash}
          onClose={() => setDrawer(null)}
          onSaved={() => {
            setDrawer(null);
            reload();
          }}
        />
      )}
    </>
  );
}
