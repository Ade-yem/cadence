/**
 * @file Reception catalogue: what can be sold, for how much, and how many Dispatch has left.
 */
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { CatalogItem } from '@repo/ui/api/contracts';
import {
  Button,
  ButtonLink,
  DataTable,
  FilterBar,
  PageHeader,
  Panel,
  SearchField,
  SelectField,
  Status,
  type Column,
} from '@repo/ui/kit';
import { can, type LiveContext } from '../kit-hooks';
import { formatLeft, formatPrice, soldBy, useAvailability } from './availability';
import { clock, plural } from '../common';
import { normalizeName } from './model';

export function CataloguePage({
  context,
  items,
}: {
  context: LiveContext;
  items: CatalogItem[];
}): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const stock = useAvailability(context);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('');
  const inStock = (item: CatalogItem) => stock.left(item.id) > 0n;
  const rows = items.filter(
    (item) =>
      normalizeName(`${item.name} ${item.sku ?? ''}`).includes(normalizeName(query)) &&
      (!show || !stock.known || inStock(item) === (show === 'in'))
  );
  const columns: Column<CatalogItem>[] = [
    {
      key: 'product',
      header: 'Product',
      phone: 'title',
      cell: (item) => (
        <>
          {item.name}
          {item.sku && <small>{item.sku}</small>}
        </>
      ),
    },
    { key: 'unit', header: 'Sold by', cell: (item) => soldBy(item.uom) },
    ...(stock.known
      ? ([
          {
            key: 'left',
            header: 'Left',
            numeric: true,
            phone: 'detail',
            phoneLabel: 'Left:',
            cell: (item) => formatLeft(stock.left(item.id)),
          },
          {
            key: 'status',
            header: 'Status',
            phone: 'status',
            cell: (item) =>
              inStock(item) ? (
                <Status tone="done">Available</Status>
              ) : (
                <Status tone="problem">Out of stock</Status>
              ),
          },
        ] satisfies Column<CatalogItem>[])
      : []),
    { key: 'price', header: 'Price', numeric: true, phone: 'value', cell: formatPrice },
  ];
  return (
    <>
      <PageHeader
        title="Catalogue"
        description="What you can sell today, and for how much. A manager sets the prices."
        actions={
          can(context.session, 'orders:create') && (
            <ButtonLink to={`${base}/orders/new`} tone="primary" icon={<Plus size={18} />}>
              New order
            </ButtonLink>
          )
        }
      />
      <Panel>
        <FilterBar
          count={`${plural(rows.length, 'product')}${stock.at ? `, as of ${clock(stock.at)}` : ''}`}
        >
          <SearchField label="Product name or code" value={query} onChange={setQuery} />
          <SelectField
            label="Show"
            hideLabel
            value={show}
            onChange={setShow}
            options={[
              { value: '', label: 'All products' },
              { value: 'in', label: 'Available now' },
              { value: 'out', label: 'Out of stock' },
            ]}
          />
        </FilterBar>
        <DataTable
          label="Products"
          columns={columns}
          rows={stock.settled ? rows : null}
          rowKey={(item) => item.id}
          error={stock.error}
          onRetry={stock.reload}
          empty={
            query || show
              ? {
                  title: query ? `No products match “${query}”` : 'No products here',
                  text: 'Check the spelling, or ask a manager to add it.',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setShow('');
                      }}
                    >
                      Show all products
                    </Button>
                  ),
                }
              : {
                  title: 'No products yet',
                  text: 'Products appear here once a manager adds them.',
                }
          }
        />
      </Panel>
    </>
  );
}
