/** @file Dispatch overview: the shift, what is waiting, what is in stock and what was just done. */
import React, { useState } from 'react';
import { Link } from 'react-router';
import {
  Button,
  ButtonLink,
  DataTable,
  EmptyMessage,
  PageHeader,
  Panel,
  WorkList,
  type WorkItem,
} from '@repo/ui/kit';
import {
  parseActivityItem,
  parseFulfillmentOrder,
  parsePendingTransfer,
} from '../../../api/operations';
import { greeting, longDay, plural, whenExactly } from '../common';
import { can, useKeysetList, usePagedList, type LiveContext } from '../kit-hooks';
import { ShiftStatus } from '../shift/ShiftStatus';
import { STOCK_COLUMNS, useDispatchStock } from './stock';

export function DispatchOverview({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const [now] = useState(() => new Date());
  const readsTransfers = can(session, 'transfer:read');
  const readsOrders = can(session, 'fulfillment:read');
  const readsStock = can(session, 'inventory:read');
  // Oldest first, so the first row says how long the work has waited.
  const transfers = usePagedList(context, '/api/v1/transfers/pending', parsePendingTransfer, {
    pageSize: 1,
    enabled: readsTransfers,
  });
  const orders = usePagedList(context, '/api/v1/fulfillment/queue', parseFulfillmentOrder, {
    pageSize: 1,
    enabled: readsOrders,
  });
  const stock = useDispatchStock(context, { pageSize: 8, enabled: readsStock });
  const logs = useKeysetList(context, '/api/v1/activity', parseActivityItem, { limit: 5 });

  const batches = transfers.pageInfo?.totalRecords ?? 0;
  const waiting = orders.pageInfo?.totalRecords ?? 0;
  const work: WorkItem[] = [];
  if (batches)
    work.push({
      id: 'count',
      title: `${plural(batches, 'batch', 'batches')} to count`,
      detail:
        batches === 1
          ? `${transfers.rows![0]!.number}, sent at ${whenExactly(transfers.rows![0]!.createdAt)}`
          : `Oldest has waited since ${whenExactly(transfers.rows![0]!.createdAt)}`,
      action: (
        <ButtonLink to={`${base}/transfers`} tone="primary">
          Count
        </ButtonLink>
      ),
    });
  if (waiting)
    work.push({
      id: 'fulfil',
      title: `${plural(waiting, 'order')} to fulfil`,
      detail: `Oldest has waited since ${whenExactly(orders.rows![0]!.pushedAt)}`,
      action: (
        <ButtonLink to={`${base}/fulfilment`} tone={batches ? 'default' : 'primary'}>
          Open
        </ButtonLink>
      ),
    });
  const failed = transfers.error ?? orders.error;
  const loading = (readsTransfers && !transfers.rows) || (readsOrders && !orders.rows);

  return (
    <>
      <PageHeader title={`${greeting(now)}, ${session.displayName}`} description={longDay(now)} />
      <ShiftStatus
        context={context}
        why="Start one so the finished goods are counted against your name."
      />
      <Panel title="Waiting for you">
        {failed ? (
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load your work"
              action={
                <Button
                  onClick={() => {
                    transfers.reload();
                    orders.reload();
                  }}
                >
                  Try again
                </Button>
              }
            >
              {failed}
            </EmptyMessage>
          </div>
        ) : loading ? (
          <p role="status" className="cd-pad">
            Loading your work…
          </p>
        ) : work.length ? (
          <WorkList items={work} />
        ) : (
          <EmptyMessage title="Nothing is waiting">
            Batches from Production and orders from Reception appear here.
          </EmptyMessage>
        )}
      </Panel>
      {readsStock && (
        <Panel title="Stock in Dispatch" aside={<Link to={`${base}/stock`}>Movements</Link>}>
          <DataTable
            label="Stock in Dispatch"
            columns={STOCK_COLUMNS}
            rows={stock.rows}
            rowKey={(row) => row.itemId}
            error={stock.error}
            onRetry={stock.reload}
            empty={{
              title: 'No stock yet',
              text: 'Accept a batch from Production to bring stock in.',
            }}
          />
        </Panel>
      )}
      <Panel title="Latest records" aside={<Link to={`${base}/history`}>All logs</Link>}>
        <DataTable
          label="Latest records"
          rows={logs.rows}
          rowKey={(entry) => `${entry.type}-${entry.id}`}
          error={logs.error}
          onRetry={logs.reload}
          empty={{ title: 'Nothing recorded yet' }}
          columns={[
            {
              key: 'what',
              header: 'What happened',
              phone: 'title',
              cell: (entry) => (
                <>
                  {entry.title}
                  {entry.detail && <small>{entry.detail}</small>}
                </>
              ),
            },
            {
              key: 'time',
              header: 'Time',
              numeric: true,
              phone: 'status',
              cell: (entry) => whenExactly(entry.occurredAt),
            },
          ]}
        />
      </Panel>
    </>
  );
}
