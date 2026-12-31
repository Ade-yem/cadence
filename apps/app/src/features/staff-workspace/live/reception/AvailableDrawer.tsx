/** @file What can be sold right now, opened from the overview. Finished goods and prices only. */
import React, { useState } from 'react';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { ButtonLink, DataTable, Modal, ModalFooter, SearchField, Status } from '@repo/ui/kit';
import { can, type LiveContext } from '../kit-hooks';
import { formatLeft, formatPrice, soldBy, useAvailability } from './availability';
import { clock } from '../common';
import { normalizeName } from './model';

export function AvailableDrawer({
  context,
  items,
  onClose,
}: {
  context: LiveContext;
  items: CatalogItem[];
  onClose: () => void;
}): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const stock = useAvailability(context);
  const [query, setQuery] = useState('');
  const rows = items.filter((item) => normalizeName(item.name).includes(normalizeName(query)));
  return (
    <Modal
      open
      placement="side"
      onClose={onClose}
      title="What’s available"
      description={
        stock.at
          ? `Finished goods ready to sell, as of ${clock(stock.at)}.`
          : 'Finished goods ready to sell.'
      }
      footer={
        <ModalFooter>
          <ButtonLink to={`${base}/catalogue`}>Open catalogue</ButtonLink>
          {can(context.session, 'orders:create') && (
            <ButtonLink to={`${base}/orders/new`} tone="primary">
              New order
            </ButtonLink>
          )}
        </ModalFooter>
      }
    >
      <SearchField label="Product name" value={query} onChange={setQuery} />
      <DataTable
        label="Available products"
        rows={stock.settled ? rows : null}
        rowKey={(item) => item.id}
        error={stock.error}
        onRetry={stock.reload}
        empty={{ title: query ? `No products match “${query}”` : 'No products yet' }}
        columns={[
          {
            key: 'product',
            header: 'Product',
            phone: 'title',
            cell: (item) => (
              <>
                {item.name}
                <small>{soldBy(item.uom)}</small>
              </>
            ),
          },
          { key: 'price', header: 'Price', numeric: true, phone: 'detail', cell: formatPrice },
          {
            key: 'left',
            header: 'Left',
            numeric: true,
            phone: 'value',
            cell: (item) =>
              stock.left(item.id) > 0n ? (
                formatLeft(stock.left(item.id))
              ) : (
                <Status tone="problem">Out</Status>
              ),
          },
        ]}
      />
    </Modal>
  );
}
