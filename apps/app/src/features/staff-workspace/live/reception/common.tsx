/**
 * @file What the Reception pages share: the order columns.
 */
import type { OrderDto } from '@repo/shared';
import { Status, type Column } from '@repo/ui/kit';
import { formatMoney } from '../../../api/decimal';
import { when } from '../common';
import { customerLabel, itemsText, orderStage, paymentText, stageTone } from './model';

const money = (order: OrderDto) => (amount: string) => formatMoney(amount, order.currency);

export const ORDER_COLUMNS: readonly Column<OrderDto>[] = [
  {
    key: 'order',
    header: 'Order',
    phone: 'title',
    cell: (order) => (
      <>
        {order.number}
        <small>{customerLabel(order)}</small>
      </>
    ),
  },
  { key: 'items', header: 'Items', phone: 'detail', cell: itemsText },
  { key: 'taken', header: 'Taken', cell: (order) => when(order.createdAt) },
  { key: 'payment', header: 'Payment', cell: (order) => paymentText(order, money(order)) },
  {
    key: 'status',
    header: 'Status',
    phone: 'status',
    cell: (order) => <Status tone={stageTone(order)}>{orderStage(order)}</Status>,
  },
  {
    key: 'total',
    header: 'Total',
    phone: 'value',
    numeric: true,
    cell: (order) => formatMoney(order.totalAmount, order.currency),
  },
];

/** The same columns on a customer's own page, where their name would repeat on every row. */
export const CUSTOMER_ORDER_COLUMNS: readonly Column<OrderDto>[] = ORDER_COLUMNS.map((column) =>
  column.key === 'order' ? { ...column, cell: (order) => order.number } : column
);
