import { useState } from 'react';
import type { OrderDto } from '@repo/shared';
import { Button } from '../../../../components/shared';
import { formatMoney, formatQuantity } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { OperationDetail } from '../OperationDetail';
import { OffsetList } from '../OperationLists';
import { OperationTable, type Column } from '../OperationPanel';
import { ledgerDate, statusLabel } from '../operation-data';

const SALES_PARAMS = {
  status: 'PAID_PENDING_DISPATCH,CREDIT_APPROVED_PENDING_DISPATCH,PUSHED,FULFILLED',
};

function TenderBreakdown({ order }: { order: OrderDto }) {
  if (!order.payments.length) return <span>No tenders recorded</span>;
  return (
    <ul className="space-y-gutter-xs">
      {order.payments.map((tender) => (
        <li key={tender.id} className="whitespace-nowrap">
          {statusLabel(tender.tenderType)}{' '}
          <span className="font-mono tabular-nums">
            {formatMoney(tender.amount, order.currency)}
          </span>
          {tender.reversesPaymentId && <span> (reversal)</span>}
        </li>
      ))}
    </ul>
  );
}

export function OrderPanels({ mode }: { mode: 'orders' | 'sales' | 'tenders' }) {
  const [selected, select] = useState<OrderDto | null>(null);
  const sales = mode === 'sales';
  const tenders = mode === 'tenders';
  const title = sales ? 'Sales orders' : tenders ? 'Order tenders' : 'Orders';
  const columns: Column<OrderDto>[] = [
    {
      heading: 'Order',
      cell: (row) =>
        sales ? (
          row.number
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => select(row)}
            aria-label={`View ${row.number}`}
          >
            {row.number}
          </Button>
        ),
    },
    { heading: 'Customer', cell: (row) => row.customerName ?? 'Walk-in' },
    { heading: 'Status', cell: (row) => statusLabel(row.status) },
    { heading: 'Total', cell: (row) => formatMoney(row.totalAmount, row.currency), numeric: true },
  ];
  if (sales) columns.push({ heading: 'Tenders', cell: (row) => <TenderBreakdown order={row} /> });
  if (mode === 'orders')
    columns.push({
      heading: 'Dispatch',
      cell: (row) =>
        row.fulfilledAt
          ? `Fulfilled · ${ledgerDate(row.fulfilledAt)}`
          : row.pushedAt
            ? `Pushed · ${ledgerDate(row.pushedAt)}`
            : '—',
    });

  return (
    <>
      <OffsetList
        title={title}
        emptyTitle={sales ? 'No sales' : 'No orders'}
        path="/api/v1/orders"
        parse={parseOrder}
        params={sales ? SALES_PARAMS : undefined}
        columns={columns}
      />
      {selected && (
        <OperationDetail
          key={selected.id}
          title={tenders ? `Tenders for ${selected.number}` : `Order ${selected.number}`}
          path={`/api/v1/orders/${encodeURIComponent(selected.id)}`}
          parse={parseOrder}
          onClose={() => select(null)}
        >
          {(order) =>
            tenders ? (
              <TenderBreakdown order={order} />
            ) : (
              <div className="space-y-gutter-md">
                <p>
                  {statusLabel(order.status)} · {statusLabel(order.paymentStatus)}
                </p>
                {order.pushedAt && <p>Pushed {ledgerDate(order.pushedAt)}</p>}
                {order.fulfilledAt && <p>Fulfilled {ledgerDate(order.fulfilledAt)}</p>}
                <OperationTable
                  title="Order items"
                  rows={order.items}
                  rowKey={(row) => row.itemId}
                  columns={[
                    { heading: 'Item', cell: (row) => row.name },
                    {
                      heading: 'Quantity',
                      cell: (row) => formatQuantity(row.quantity),
                      numeric: true,
                    },
                    {
                      heading: 'Line total',
                      cell: (row) => formatMoney(row.lineTotal, order.currency),
                      numeric: true,
                    },
                  ]}
                />
              </div>
            )
          }
        </OperationDetail>
      )}
    </>
  );
}
