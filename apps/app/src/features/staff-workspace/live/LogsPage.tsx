/** @file A department's logs: everything it recorded, newest first. */
import React, { useMemo, useState } from 'react';
import type { ActivityItemDto } from '@repo/shared';
import {
  Button,
  DataTable,
  FilterBar,
  Notice,
  PageHeader,
  Panel,
  SearchField,
  SelectField,
} from '@repo/ui/kit';
import { formatMoney } from '../../api/decimal';
import { parseActivityItem, parseDuty } from '../../api/operations';
import { useDebounced, useKeysetList, useResource, type LiveContext } from './kit-hooks';
import { DATE_OPTIONS, dayKey, fromDate, whenExactly } from './common';

/** Records that open the page they came from rather than a page of their own. */
const PAGE_OF: Record<string, string> = {
  transfer: '/transfers',
  fulfilment: '/fulfilment',
  count: '/stock',
  adjustment: '/stock',
};

/** Where a manager reads more about an entry. Some, such as a sent order, have no page here. */
function managerTarget(
  base: string,
  { type, target: { kind, id }, occurredAt, departmentName }: ActivityItemDto,
  ownDepartment: string | undefined
): string | null {
  const money = `${base}/finances?day=${dayKey(new Date(occurredAt))}`;
  switch (kind) {
    case 'receipt':
      return `${base}/deliveries?delivery=${id}`;
    case 'purchase_order':
      return `${base}/purchase-orders?order=${id}`;
    case 'expense':
    case 'income':
      return `${money}&open=${id}`;
    case 'batch':
      return `${base}/batches?batch=${id}`;
    case 'customer':
      return `${base}/customers`;
    case 'order':
      return type.startsWith('PAYMENT') ? money : null;
    case 'shift':
      return `${base}/shifts${type === 'SHIFT_SEALED' ? '?view=handovers' : ''}`;
    case 'count':
    case 'adjustment':
      return departmentName === ownDepartment ? `${base}/stock` : null;
    default:
      return null;
  }
}

export function LogsPage({
  context,
  description,
  searchLabel,
  emptyText,
  money = false,
  oversees = false,
}: {
  context: LiveContext;
  description: string;
  /** What the search covers, such as "Order, customer or person". */
  searchLabel: string;
  emptyText: string;
  /** Shows the amount column. Only for departments that handle money. */
  money?: boolean;
  /** Every department's records, for a manager: with a department filter and column. */
  oversees?: boolean;
}): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const [query, setQuery] = useState('');
  const [date, setDate] = useState('');
  const search = useDebounced(query.trim());
  const [departmentId, setDepartmentId] = useState('');
  const duty = useResource(context, '/api/v1/shifts/on-duty', parseDuty, oversees);
  const params = useMemo(
    () => ({
      q: search || undefined,
      from: fromDate(date),
      departmentId: departmentId || undefined,
    }),
    [search, date, departmentId]
  );
  const logs = useKeysetList(context, '/api/v1/activity', parseActivityItem, { params });
  const theirs = ({ target: { kind, id } }: ActivityItemDto) =>
    kind === 'order'
      ? `${base}/records/${id}`
      : kind === 'customer'
        ? `${base}/customers/${id}`
        : kind === 'batch'
          ? `${base}/records?batch=${id}`
          : `${base}${PAGE_OF[kind] ?? '/shift'}`;
  const target = (entry: ActivityItemDto) =>
    oversees ? managerTarget(base, entry, context.session.departmentName) : theirs(entry);
  const moreFailed = logs.rows && logs.error;
  return (
    <>
      <PageHeader title="Logs" description={description} />
      <Panel>
        <FilterBar>
          <SearchField label={searchLabel} value={query} onChange={setQuery} />
          <SelectField
            label="Date"
            hideLabel
            value={date}
            onChange={setDate}
            options={DATE_OPTIONS}
          />
          {oversees && (
            <SelectField
              label="Department"
              hideLabel
              value={departmentId}
              onChange={setDepartmentId}
              options={[
                { value: '', label: 'All departments' },
                ...(duty.data ?? []).map((d) => ({
                  value: d.departmentId,
                  label: d.departmentName,
                })),
              ]}
            />
          )}
        </FilterBar>
        <DataTable
          label="Logs"
          rows={logs.rows}
          rowKey={(entry) => `${entry.type}-${entry.id}`}
          rowLink={target}
          error={logs.rows ? null : logs.error}
          onRetry={logs.reload}
          empty={
            search || date || departmentId
              ? {
                  title: search ? `Nothing matches “${search}”` : 'Nothing recorded here',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setDate('');
                        setDepartmentId('');
                      }}
                    >
                      Show everything
                    </Button>
                  ),
                }
              : {
                  title: 'Nothing recorded yet',
                  text: emptyText,
                }
          }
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
            ...(oversees
              ? [
                  {
                    key: 'department',
                    header: 'Department',
                    cell: (entry: ActivityItemDto) => entry.departmentName,
                  },
                ]
              : []),
            { key: 'by', header: 'By', phone: 'detail', cell: (entry) => entry.actorName },
            ...(money
              ? [
                  {
                    key: 'amount',
                    header: 'Amount',
                    numeric: true,
                    phone: 'value' as const,
                    cell: (entry: ActivityItemDto) =>
                      entry.amount ? formatMoney(entry.amount, entry.currency) : '',
                  },
                ]
              : []),
            {
              key: 'time',
              header: 'Time',
              numeric: true,
              phone: 'status',
              cell: (entry) => whenExactly(entry.occurredAt),
            },
          ]}
        />
        {(logs.hasMore || moreFailed) && (
          <div className="cd-pad">
            {moreFailed && <Notice tone="problem" title={logs.error!} />}
            <Button
              busy={logs.loadingMore}
              busyLabel="Loading…"
              onClick={() => void logs.loadMore()}
            >
              Show older entries
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
}
