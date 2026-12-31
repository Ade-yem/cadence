/** @file What the two Purchasing pages, the overview and the forms share. */
import React from 'react';
import type { PurchasingSummaryDto } from '@repo/shared';
import { ButtonLink, DataTable, PageHeader, PageTabs, Status } from '@repo/ui/kit';
import { measure } from '../common';
import { can, type LiveContext } from '../kit-hooks';
import { dueText } from './model';

export const base = (context: LiveContext): string => `/workspace/${context.session.departmentId}`;

/** The heading, actions and tabs of Purchasing. `main` is the action this tab is mostly for. */
export function PurchasingHeader({
  context,
  tab,
}: {
  context: LiveContext;
  tab: 'purchase-orders' | 'deliveries';
}): React.ReactElement {
  const at = base(context);
  const orders = tab === 'purchase-orders';
  const raise = (
    <ButtonLink key="raise" to={`${at}/purchase-orders/new`} tone={orders ? 'primary' : 'default'}>
      Raise purchase order
    </ButtonLink>
  );
  const deliver = (
    <ButtonLink key="deliver" to={`${at}/deliveries/new`} tone={orders ? 'default' : 'primary'}>
      Record delivery
    </ButtonLink>
  );
  return (
    <>
      <PageHeader
        title="Purchasing"
        actions={
          can(context.session, 'procurement:create') &&
          (orders ? [deliver, raise] : [raise, deliver])
        }
      />
      <PageTabs
        label="Purchasing"
        current={`${at}/${tab}`}
        items={[
          { to: `${at}/purchase-orders`, label: 'Purchase orders' },
          { to: `${at}/deliveries`, label: 'Deliveries' },
        ]}
      />
    </>
  );
}

/** Everything suppliers still owe, soonest first. */
export function StillToCome({
  context,
  summary,
  error,
  onRetry,
  limit,
}: {
  context: LiveContext;
  summary: PurchasingSummaryDto | null;
  error: string | null;
  onRetry: () => void;
  limit?: number;
}): React.ReactElement {
  return (
    <DataTable
      label="Goods still to come"
      rows={summary ? summary.toCome.slice(0, limit) : null}
      rowKey={(row) => `${row.purchaseOrderId}-${row.itemId}`}
      rowLink={(row) => `${base(context)}/purchase-orders?order=${row.purchaseOrderId}`}
      error={error}
      onRetry={onRetry}
      empty={{ title: 'Nothing to come', text: 'Every order has been delivered.' }}
      columns={[
        { key: 'item', header: 'Material', phone: 'title', cell: (row) => row.itemName },
        { key: 'supplier', header: 'Supplier', phone: 'detail', cell: (row) => row.supplierName },
        {
          key: 'expected',
          header: 'Expected',
          phone: 'status',
          cell: (row) => {
            const due = dueText(row.expectedOn);
            return due.tone === 'neutral' ? due.text : <Status tone={due.tone}>{due.text}</Status>;
          },
        },
        {
          key: 'quantity',
          header: 'Still to come',
          numeric: true,
          phone: 'value',
          cell: (row) => measure(row.quantity, row.uom),
        },
      ]}
    />
  );
}
