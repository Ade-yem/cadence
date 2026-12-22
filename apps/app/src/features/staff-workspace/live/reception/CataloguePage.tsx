/**
 * @file Reception catalogue: the products that can be sold and how many Dispatch has available.
 * The quantity is Dispatch's finished-stock balance, the same figure the New order page checks.
 */
import React, { useMemo, useState } from 'react';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { formatMoney, unscaled } from '../../../api/decimal';
import { can, type LiveContext } from '../kit-hooks';
import { useAvailability } from './availability';
import { PageTitle, Rx, SearchField } from './parts';

const FILTERS = ['All products', 'In stock', 'Out of stock'] as const;
type Filter = (typeof FILTERS)[number];

export function CataloguePage({
  context,
  items,
}: {
  context: LiveContext;
  items: CatalogItem[];
}): React.ReactElement {
  const canPrice = can(context.session, 'items:price:read');
  const available = useAvailability(context);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All products');

  const stock = (item: CatalogItem): bigint | null =>
    available ? (available.get(item.id) ?? 0n) : null;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (q && !`${item.name} ${item.sku ?? ''}`.toLowerCase().includes(q)) return false;
      const qty = available ? (available.get(item.id) ?? 0n) : null;
      if (filter === 'In stock') return qty !== null && qty > 0n;
      if (filter === 'Out of stock') return qty !== null && qty <= 0n;
      return true;
    });
  }, [items, query, filter, available]);

  return (
    <Rx>
      <PageTitle title="Product catalogue" />
      <section className="panel order-panel" aria-label="Products available to sell">
        <div className="table-toolbar">
          <div className="filters" role="group" aria-label="Filter products">
            {FILTERS.map((label) => (
              <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>
                {label}
              </button>
            ))}
          </div>
          <SearchField
            value={query}
            onChange={setQuery}
            label="Search products"
            placeholder="Search name or SKU"
          />
        </div>
        {visible.length === 0 ? (
          <p className="empty">No matching products.</p>
        ) : (
          <div className="table-scroll">
            <table className="orders-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">SKU</th>
                  <th scope="col">Unit</th>
                  {canPrice && (
                    <th scope="col" className="number">
                      Unit price
                    </th>
                  )}
                  <th scope="col" className="number">
                    Available in Dispatch
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const qty = stock(item);
                  return (
                    <tr key={item.id}>
                      <th scope="row">{item.name}</th>
                      <td className="mono muted">{item.sku ?? '—'}</td>
                      <td className="mono muted">{item.uom}</td>
                      {canPrice && (
                        <td className="mono number">
                          {item.sellingPrice !== null && item.currency !== null
                            ? formatMoney(item.sellingPrice, item.currency)
                            : 'Unavailable'}
                        </td>
                      )}
                      <td className="number">
                        {qty === null ? (
                          <span className="muted">—</span>
                        ) : (
                          <span className={qty > 0n ? 'stock-in mono' : 'stock-out mono'}>
                            {qty > 0n ? unscaled(qty).replace(/\.?0+$/, '') : 'Out of stock'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Rx>
  );
}
