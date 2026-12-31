/** @file Purchase orders: what was ordered, what is still to come, and one order in a panel. */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { PurchaseOrderDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  ButtonLink,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  ModalFooter,
  Notice,
  Pager,
  Panel,
  SearchField,
  Section,
  SelectField,
  Status,
} from '@repo/ui/kit';
import { formatMoney, scaled } from '../../../api/decimal';
import { parsePurchaseOrder, parsePurchasingSummary } from '../../../api/operations';
import { dateOnly, measure, plural, whenExactly } from '../common';
import {
  can,
  useDebounced,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { ReasonDialog } from '../ReasonDialog';
import { goodsText, orderStatus, orderedGoods, stillToCome, times } from './model';
import { PurchasingHeader, StillToCome, base } from './purchasing';

const PAGE_SIZE = 25;
const STATUSES = [
  { value: '', label: 'Any status' },
  { value: 'OPEN', label: 'Open' },
  { value: 'PARTIALLY_RECEIVED', label: 'Partly received' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'CANCELLED', label: 'Cancelled' },
];
const startOfMonth = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
};

function OrderStatus({ order }: { order: PurchaseOrderDto }) {
  const status = orderStatus(order);
  return <Status tone={status.tone}>{status.text}</Status>;
}

function OrderDrawer({
  context,
  id,
  onClose,
  onChanged,
}: {
  context: LiveContext;
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const path = `/api/v1/procurement/purchase-orders/${encodeURIComponent(id)}`;
  const { data: order, error, reload } = useResource(context, path, parsePurchaseOrder);
  const [cancelling, setCancelling] = useState(false);
  const cancel = useSubmit(context);
  const open = order?.status === 'OPEN' || order?.status === 'PARTIALLY_RECEIVED';
  const started = order?.status === 'PARTIALLY_RECEIVED';
  if (cancelling && order)
    return (
      <ReasonDialog
        title={started ? `Cancel the rest of ${order.number}?` : `Cancel ${order.number}?`}
        message={
          started
            ? 'What has arrived stays in stock. Nothing more can be received against this order.'
            : 'The order stays in the records, marked cancelled.'
        }
        placeholder="For example: the supplier is out of stock"
        confirmLabel={started ? 'Cancel the rest' : 'Cancel order'}
        keepLabel="Keep order"
        busy={cancel.busy}
        error={cancel.error}
        onClose={() => setCancelling(false)}
        onConfirm={async (reason) => {
          const done = await cancel.submit(
            `${path}/cancel`,
            { reason, expectedVersion: order.version },
            parsePurchaseOrder
          );
          if (!done) return;
          toast.success(
            started ? `The rest of ${done.number} is cancelled` : `${done.number} cancelled`
          );
          onChanged();
        }}
      />
    );
  return (
    <Modal
      open
      placement="side"
      title={order?.number ?? 'Purchase order'}
      description={
        order
          ? `${order.supplierName}, raised by ${order.createdByName}, ${whenExactly(order.createdAt)}`
          : undefined
      }
      onClose={onClose}
      footer={
        order &&
        open && (
          <ModalFooter>
            {can(context.session, 'procurement:po:cancel') && (
              <Button onClick={() => setCancelling(true)}>
                {started ? 'Cancel the rest' : 'Cancel order'}
              </Button>
            )}
            {can(context.session, 'procurement:create') && (
              <ButtonLink tone="primary" to={`${base(context)}/deliveries/new?order=${order.id}`}>
                Record delivery
              </ButtonLink>
            )}
          </ModalFooter>
        )
      }
    >
      {!order ? (
        error ? (
          <Notice
            tone="problem"
            title="Couldn’t load this order"
            action={<Button onClick={reload}>Try again</Button>}
          >
            {error}
          </Notice>
        ) : (
          <p role="status">Loading the order…</p>
        )
      ) : (
        <>
          <Facts
            items={[
              { label: 'Status', value: <OrderStatus order={order} /> },
              {
                label: 'Expected',
                value: order.expectedOn ? dateOnly(order.expectedOn) : 'No date',
              },
              ...(order.cancelReason
                ? [{ label: 'Why it was cancelled', value: order.cancelReason }]
                : []),
            ]}
          />
          <Section title="Items">
            <Facts
              items={[
                ...order.lines.map((line) => ({
                  label: `${line.itemName}, ${measure(line.orderedQuantity, line.uom)} at ${formatMoney(line.expectedUnitCost, order.currency)}`,
                  value: formatMoney(
                    times(line.orderedQuantity, line.expectedUnitCost),
                    order.currency
                  ),
                })),
                {
                  label: 'Total',
                  value: formatMoney(order.totalAmount, order.currency),
                  total: true,
                },
              ]}
            />
          </Section>
          {open && (
            <Section title="Still to come">
              <Facts
                items={order.lines.map((line) => ({
                  label: line.itemName,
                  value:
                    scaled(stillToCome(line)) > 0n
                      ? `${measure(stillToCome(line), line.uom)} of ${measure(line.orderedQuantity, line.uom)}`
                      : 'All here',
                }))}
              />
            </Section>
          )}
          <Section title="Deliveries">
            {order.receipts?.length ? (
              <Facts
                items={order.receipts.map((receipt) => ({
                  label: (
                    <Link to={`${base(context)}/deliveries?delivery=${receipt.id}`}>
                      {receipt.number}, {dateOnly(receipt.receivedOn)}
                    </Link>
                  ),
                  value:
                    receipt.status === 'REVERSED'
                      ? 'Reversed'
                      : formatMoney(receipt.totalAmount, receipt.currency),
                }))}
              />
            ) : (
              <p>None yet</p>
            )}
          </Section>
          {order.notes && (
            <Section title="Notes">
              <p>{order.notes}</p>
            </Section>
          )}
        </>
      )}
    </Modal>
  );
}

export function OrdersPage({ context }: { context: LiveContext }): React.ReactElement {
  const [params, setParams] = useAddress();
  const status = STATUSES.find((o) => o.value === params.get('status'))?.value ?? '';
  const openId = params.get('order');
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${status}|${search}`);
  const [month] = useState(startOfMonth);
  const summary = useResource(
    context,
    `/api/v1/procurement/purchase-orders/summary?from=${encodeURIComponent(month)}`,
    parsePurchasingSummary
  );
  const list = usePagedList(context, '/api/v1/procurement/purchase-orders', parsePurchaseOrder, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ status: status || undefined, search: search || undefined }),
      [status, search]
    ),
  });
  const totals = summary.data;
  const money = (amount: string) => formatMoney(amount, totals?.currency);

  return (
    <>
      <PurchasingHeader context={context} tab="purchase-orders" />
      {totals && (
        <BalanceLine
          parts={[
            {
              label: `Ordered this month, ${plural(totals.ordered.count, 'order')}`,
              value: money(totals.ordered.amount),
            },
            {
              label: `Delivered this month, ${plural(totals.delivered.count, 'delivery', 'deliveries')}`,
              value: money(totals.delivered.amount),
            },
            {
              label: `Still to be delivered, ${plural(totals.outstanding.count, 'order')}`,
              value: money(totals.outstanding.amount),
              kind: 'total',
            },
          ]}
        />
      )}
      <Panel title="Still to be delivered">
        <StillToCome
          context={context}
          summary={totals}
          error={summary.error}
          onRetry={summary.reload}
        />
      </Panel>
      <Panel title="All orders">
        <FilterBar>
          <SearchField label="Order number or supplier" value={query} onChange={setQuery} />
          <SelectField
            label="Status"
            hideLabel
            value={status}
            onChange={(value) => setParams({ status: value })}
            options={STATUSES}
          />
        </FilterBar>
        <DataTable
          label="Purchase orders"
          rows={list.rows}
          rowKey={(order) => order.id}
          onOpen={(order) => setParams({ order: order.id })}
          error={list.error}
          onRetry={list.reload}
          empty={
            search || status
              ? {
                  title: search ? `Nothing matches “${search}”` : 'No orders with this status',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setParams({ status: null });
                      }}
                    >
                      Show all orders
                    </Button>
                  ),
                }
              : {
                  title: 'No purchase orders yet',
                  text: 'Raise one when you order from a supplier, then record deliveries against it.',
                }
          }
          columns={[
            {
              key: 'order',
              header: 'Order',
              phone: 'title',
              cell: (order) => (
                <>
                  {order.number}
                  <small>{order.supplierName}</small>
                </>
              ),
            },
            {
              key: 'items',
              header: 'Items',
              phone: 'detail',
              cell: (order) => goodsText(orderedGoods(order)),
            },
            {
              key: 'expected',
              header: 'Expected',
              cell: (order) => (order.expectedOn ? dateOnly(order.expectedOn) : 'No date'),
            },
            {
              key: 'status',
              header: 'Status',
              phone: 'status',
              cell: (order) => <OrderStatus order={order} />,
            },
            {
              key: 'total',
              header: 'Total',
              numeric: true,
              phone: 'value',
              cell: (order) => formatMoney(order.totalAmount, order.currency),
            },
          ]}
        />
        {list.pageInfo && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={setPage}
          />
        )}
      </Panel>
      {openId && (
        <OrderDrawer
          key={openId}
          context={context}
          id={openId}
          onClose={() => setParams({ order: null })}
          onChanged={() => {
            setParams({ order: null });
            summary.reload();
            list.reload();
          }}
        />
      )}
    </>
  );
}
