import { useState } from 'react';
import { deriveOrderProgress, type OrderDto } from '@repo/shared';
import { Button } from '../../../../components/shared';
import { formatMoney } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { RecordModal } from '../RecordModal';
import { StatusChip } from '../StatusChip';
import { ledgerDate, statusLabel } from '../operation-data';
import { OrderDetailBody, paymentTone } from './OrderDetailBody';

const FILTERS = [
  { key: 'all', label: 'All', status: undefined },
  { key: 'awaiting', label: 'Awaiting payment', status: 'PENDING_SETTLEMENT' },
  {
    key: 'reception',
    label: 'At Reception',
    status: 'PAID_PENDING_DISPATCH,CREDIT_APPROVED_PENDING_DISPATCH',
  },
  { key: 'dispatch', label: 'In Dispatch', status: 'PUSHED' },
  { key: 'fulfilled', label: 'Fulfilled', status: 'FULFILLED' },
  { key: 'cancelled', label: 'Cancelled', status: 'CANCELLED' },
] as const;

/** The only place orders are listed. Click a row for everything about the order. */
export function OrdersList({ onOpen }: { onOpen: (order: OrderDto) => void }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>(FILTERS[0]);
  return (
    <>
      <div
        role="group"
        aria-label="Filter orders by status"
        className="flex flex-wrap gap-gutter-sm"
      >
        {FILTERS.map((option) => (
          <Button
            key={option.key}
            size="sm"
            variant={option.key === filter.key ? 'primary' : 'secondary'}
            aria-pressed={option.key === filter.key}
            onClick={() => setFilter(option)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <OffsetList
        key={filter.key}
        title="Orders"
        emptyTitle="No orders"
        path="/api/v1/orders"
        parse={parseOrder}
        params={filter.status ? { status: filter.status } : undefined}
        onRowClick={onOpen}
        columns={[
          {
            heading: 'Order',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onOpen(row)}
                aria-label={`View ${row.number}`}
              >
                {row.number}
              </Button>
            ),
          },
          { heading: 'Customer', cell: (row) => row.customerName ?? 'Walk-in' },
          { heading: 'Status', cell: (row) => statusLabel(row.status) },
          {
            heading: 'Payment',
            cell: (row) => {
              const { label } = deriveOrderProgress(row).payment;
              return <StatusChip tone={paymentTone(label)}>{label}</StatusChip>;
            },
          },
          {
            heading: 'Total',
            cell: (row) => formatMoney(row.totalAmount, row.currency),
            numeric: true,
          },
          { heading: 'Created', cell: (row) => ledgerDate(row.createdAt) },
        ]}
      />
    </>
  );
}

export default function OrdersView() {
  const [selected, select] = useState<OrderDto | null>(null);
  return (
    <div className="grid gap-gutter-lg">
      <OrdersList onOpen={select} />
      {selected && (
        <RecordModal
          key={selected.id}
          title={`Order ${selected.number}`}
          path={`/api/v1/orders/${encodeURIComponent(selected.id)}`}
          parse={parseOrder}
          onClose={() => select(null)}
        >
          {(order) => <OrderDetailBody order={order} />}
        </RecordModal>
      )}
    </div>
  );
}
