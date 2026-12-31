/**
 * @file Reception orders: the server filters, searches and pages them. The filters live in the
 * address, so Back returns to the same list.
 */
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import {
  Button,
  ButtonLink,
  DataTable,
  FilterBar,
  FilterTabs,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  SelectField,
} from '@repo/ui/kit';
import { parseOrder } from '../../../api/operations';
import { can, useDebounced, usePagedList, type LiveContext } from '../kit-hooks';
import { DATE_OPTIONS, fromDate, plural } from '../common';
import { ORDER_COLUMNS } from './common';
import { ORDER_TABS } from './model';

export function OrdersPage({ context }: { context: LiveContext }): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const [params, setParams] = useSearchParams();
  const tab = ORDER_TABS.find((item) => item.value === params.get('tab')) ?? ORDER_TABS[0]!;
  const date = params.get('date') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [text, setText] = useState(params.get('q') ?? '');
  const search = useDebounced(text.trim());

  const set = (changes: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('page');
        for (const [key, value] of Object.entries(changes))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace: true }
    );
  useEffect(() => {
    if (search !== (params.get('q') ?? '')) set({ q: search });
    // Only typing moves the search into the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const orders = usePagedList(context, '/api/v1/orders', parseOrder, {
    page,
    params: {
      status: tab.status ? [...tab.status] : undefined,
      search: search || undefined,
      from: fromDate(date),
    },
  });
  const filtered = Boolean(search || date || tab.status);
  const newOrder = can(context.session, 'orders:create') && (
    <ButtonLink to={`${base}/orders/new`} tone="primary" icon={<Plus size={18} />}>
      New order
    </ButtonLink>
  );
  const clear = () => {
    setText('');
    setParams({}, { replace: true });
  };

  return (
    <>
      <PageHeader title="Orders" actions={newOrder} />
      <FilterTabs
        label="Order status"
        items={ORDER_TABS}
        value={tab.value}
        onChange={(value) => set({ tab: value === 'all' ? '' : value })}
      />
      <Panel>
        <FilterBar
          count={orders.pageInfo ? plural(orders.pageInfo.totalRecords, 'order') : undefined}
        >
          <SearchField label="Order number or customer" value={text} onChange={setText} />
          <SelectField
            label="Date"
            hideLabel
            value={date}
            onChange={(value) => set({ date: value })}
            options={DATE_OPTIONS}
          />
        </FilterBar>
        <DataTable
          label="Orders"
          columns={ORDER_COLUMNS}
          rows={orders.rows}
          rowKey={(order) => order.id}
          rowLink={(order) => `${base}/records/${order.id}`}
          error={orders.error}
          onRetry={orders.reload}
          empty={
            filtered
              ? {
                  title: search ? `No orders match “${search}”` : 'No orders here',
                  text: 'Check the spelling, or look at every status and date.',
                  action: <Button onClick={clear}>Show all orders</Button>,
                }
              : {
                  title: 'No orders yet',
                  text: 'Take the first order to start this list.',
                }
          }
        />
        {orders.pageInfo && (
          <Pager
            page={orders.pageInfo.page}
            pageSize={orders.pageInfo.pageSize}
            total={orders.pageInfo.totalRecords}
            onPage={(next) =>
              setParams((current) => {
                const nextParams = new URLSearchParams(current);
                nextParams.set('page', String(next));
                return nextParams;
              })
            }
          />
        )}
      </Panel>
    </>
  );
}
