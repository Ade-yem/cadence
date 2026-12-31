/** @file How a product in Dispatch is listed, on the overview and on the stock page. */
import { useMemo } from 'react';
import type { InventoryBalanceDto } from '@repo/shared';
import { Status, type Column } from '@repo/ui/kit';
import { scaled } from '../../../api/decimal';
import { parseInventoryBalance } from '../../../api/operations';
import { measure, when } from '../common';
import { usePagedList, type LiveContext } from '../kit-hooks';
import { changeText } from './model';

export const STOCK_COLUMNS: readonly Column<InventoryBalanceDto>[] = [
  { key: 'product', header: 'Product', phone: 'title', cell: (row) => row.itemName },
  {
    key: 'change',
    header: 'Last change',
    phone: 'detail',
    cell: ({ lastChange }) =>
      lastChange
        ? `${changeText(lastChange.movementType, lastChange.sourceNumber)}, ${when(lastChange.at)}`
        : '–',
  },
  {
    key: 'status',
    header: 'Status',
    phone: 'status',
    cell: (row) =>
      scaled(row.quantity) <= 0n ? (
        <Status tone="problem">Out</Status>
      ) : row.low ? (
        <Status tone="waiting">Low</Status>
      ) : null,
  },
  {
    key: 'left',
    header: 'On hand',
    numeric: true,
    phone: 'value',
    cell: (row) => measure(row.quantity, row.uom),
  },
];

/** The finished goods this department holds. */
export function useDispatchStock(
  context: LiveContext,
  options: { page?: number; pageSize: number; search?: string; enabled?: boolean }
) {
  const { departmentId } = context.session;
  const { search, ...rest } = options;
  return usePagedList(context, '/api/v1/inventory/balances', parseInventoryBalance, {
    ...rest,
    params: useMemo(
      () => ({ departmentId, itemType: 'FINISHED_GOOD', search: search || undefined }),
      [departmentId, search]
    ),
  });
}
