/** @file Finished goods in Dispatch, and every movement of one product. */
import React, { useState } from 'react';
import type { InventoryBalanceDto } from '@repo/shared';
import {
  Button,
  ButtonLink,
  DataTable,
  FilterBar,
  PageHeader,
  Pager,
  Panel,
  SearchField,
} from '@repo/ui/kit';
import { can, useDebounced, type LiveContext } from '../kit-hooks';
import { StockMovements } from '../StockMovements';
import { STOCK_COLUMNS, useDispatchStock } from './stock';

const PAGE_SIZE = 25;

export function DispatchStockPage({ context }: { context: LiveContext }): React.ReactElement {
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  // A new search starts again at the first page.
  const [paging, setPaging] = useState({ search, page: 1 });
  const page = paging.search === search ? paging.page : 1;
  const [open, setOpen] = useState<InventoryBalanceDto | null>(null);
  const list = useDispatchStock(context, { page, pageSize: PAGE_SIZE, search });
  return (
    <>
      <PageHeader
        title="Stock"
        description="Finished goods in Dispatch."
        actions={
          can(context.session, 'inventory:count') && (
            <ButtonLink to={`/workspace/${context.session.departmentId}/counts`}>
              Count stock
            </ButtonLink>
          )
        }
      />
      <Panel>
        <FilterBar>
          <SearchField label="Product name" value={query} onChange={setQuery} />
        </FilterBar>
        <DataTable
          label="Stock"
          columns={STOCK_COLUMNS}
          rows={list.rows}
          rowKey={(row) => row.itemId}
          onOpen={setOpen}
          error={list.error}
          onRetry={list.reload}
          empty={
            search
              ? {
                  title: `Nothing matches “${search}”`,
                  action: <Button onClick={() => setQuery('')}>Show all stock</Button>,
                }
              : {
                  title: 'No stock yet',
                  text: 'Accept a batch from Production to bring stock in.',
                }
          }
        />
        {list.pageInfo && list.pageInfo.totalRecords > PAGE_SIZE && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={(next) => setPaging({ search, page: next })}
          />
        )}
      </Panel>
      {open && (
        <StockMovements
          context={context}
          item={open}
          place="Dispatch"
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
