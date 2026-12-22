/**
 * @file Which API-backed pages each department type gets, and the permissions they need.
 */
import React from 'react';
import type { DepartmentType } from '@repo/shared';
import type { ReferenceData } from '../../api/reference-data';
import type { LiveContext } from './kit-hooks';
import { CashPage } from './CashLive';
import { ReceiptForm, ReceiptLedger } from './DeliveriesLive';
import { PurchaseOrdersPage } from './PurchaseOrdersLive';
import { StockPage } from './StockLive';
import { IncidentsPage } from './IncidentsLive';
import { ActivityPage } from './ActivityLive';
import { ShiftPage } from './ShiftLive';
import { BatchForm, BatchHistory } from './ProductionLive';
import { TransferIntake } from './TransfersLive';
import { FulfilmentBoard, StockCountPage } from './FulfilmentLive';
import { CustomerProfilePage, CustomersPage } from './reception/CustomersPage';
import { OrdersPage } from './reception/OrdersPage';
import { NewOrderPage } from './reception/NewOrderPage';
import { OrderDetailPage } from './reception/OrderDetailPage';
import { CreditListPage, CustomerPage } from './reception/CreditPages';
import { ShiftPage as ReceptionShiftPage } from './reception/ShiftPage';

export interface OperationalPage {
  path: string;
  /** Sidebar label; omitted for pages reached from another page. */
  label?: string;
  /** Any one of these opens the page. */
  permissions: string[];
  /** A segment such as `:id` matches any one path segment and is passed to `render` by name. */
  render: (
    context: LiveContext,
    data: ReferenceData,
    params: Record<string, string>
  ) => React.ReactElement;
}

const EXPENSES: OperationalPage = {
  path: '/expenses',
  label: 'Cash',
  permissions: ['expenses:create', 'expenses:read'],
  render: (context) => <CashPage context={context} />,
};

export const OPERATIONAL_PAGES: Record<DepartmentType, OperationalPage[]> = {
  STORE: [
    {
      path: '/receipts/new',
      label: 'Record delivery',
      permissions: ['procurement:create'],
      render: (context, data) => (
        <ReceiptForm context={context} items={data.items ?? []} suppliers={data.suppliers ?? []} />
      ),
    },
    {
      path: '/records',
      label: 'Receiving ledger',
      permissions: ['procurement:read'],
      render: (context, data) => (
        <ReceiptLedger
          context={context}
          items={data.items ?? []}
          suppliers={data.suppliers ?? []}
        />
      ),
    },
    {
      path: '/purchase-orders',
      label: 'Purchase orders',
      permissions: ['procurement:read'],
      render: (context, data) => (
        <PurchaseOrdersPage
          context={context}
          items={data.items ?? []}
          suppliers={data.suppliers ?? []}
        />
      ),
    },
    {
      path: '/stock',
      label: 'Stock',
      permissions: ['inventory:raw:read'],
      render: (context) => <StockPage context={context} />,
    },
    {
      path: '/incidents',
      label: 'Incidents',
      permissions: ['incidents:read'],
      render: (context) => <IncidentsPage context={context} />,
    },
    {
      path: '/history',
      label: 'Activity',
      permissions: [
        'procurement:read',
        'expenses:read',
        'inventory:count',
        'inventory:adjust',
        'shifts:read',
      ],
      render: (context) => <ActivityPage context={context} />,
    },
    {
      path: '/shift',
      label: 'Shift',
      permissions: ['shifts:read'],
      render: (context, data) => <ShiftPage context={context} items={data.items ?? []} />,
    },
    EXPENSES,
  ],
  PRODUCTION: [
    {
      path: '/batches/new',
      label: 'Record batch',
      permissions: ['production:create'],
      render: (context) => <BatchForm context={context} />,
    },
    {
      path: '/records',
      label: 'Batch records',
      permissions: ['production:read'],
      render: (context) => <BatchHistory context={context} />,
    },
  ],
  DISPATCH: [
    {
      path: '/transfers',
      label: 'Incoming stock',
      permissions: ['transfer:read'],
      render: (context) => <TransferIntake context={context} />,
    },
    {
      path: '/fulfilment',
      label: 'Orders to fulfil',
      permissions: ['fulfillment:read'],
      render: (context) => <FulfilmentBoard context={context} />,
    },
    {
      path: '/counts',
      label: 'Stock count',
      permissions: ['inventory:count'],
      render: (context, data) => <StockCountPage context={context} items={data.items ?? []} />,
    },
    EXPENSES,
  ],
  RECEPTION: [
    {
      path: '/records',
      label: 'Orders',
      permissions: ['orders:read'],
      render: (context) => <OrdersPage context={context} />,
    },
    {
      path: '/orders/new',
      permissions: ['orders:create'],
      render: (context, data) => (
        <NewOrderPage context={context} items={data.items ?? []} customers={data.customers ?? []} />
      ),
    },
    {
      path: '/records/:id',
      permissions: ['orders:read'],
      render: (context, _data, params) => <OrderDetailPage context={context} id={params.id!} />,
    },
    {
      path: '/credits',
      label: 'Credit',
      permissions: ['customers:ledger:read'],
      render: (context, data) => (
        <CreditListPage context={context} customers={data.customers ?? []} />
      ),
    },
    {
      path: '/credits/:id',
      permissions: ['customers:ledger:read'],
      render: (context, data, params) => (
        <CustomerPage context={context} customers={data.customers ?? []} id={params.id!} />
      ),
    },
    {
      path: '/customers',
      label: 'Customers',
      permissions: ['customers:read'],
      render: (context, data) => (
        <CustomersPage
          context={context}
          customers={data.customers ?? []}
          currency={data.items?.find((i) => i.currency)?.currency ?? null}
        />
      ),
    },
    {
      path: '/customers/:id',
      permissions: ['customers:read'],
      render: (context, data, params) => (
        <CustomerProfilePage context={context} customers={data.customers ?? []} id={params.id!} />
      ),
    },
    {
      path: '/shift',
      label: 'Shift',
      permissions: ['shifts:read'],
      render: (context, data) => (
        <ReceptionShiftPage
          context={context}
          currency={data.items?.find((i) => i.currency)?.currency}
        />
      ),
    },
    {
      path: '/history',
      label: 'Logs',
      permissions: ['shifts:read', 'expenses:read'],
      render: (context) => <ActivityPage context={context} />,
    },
    { ...EXPENSES, label: undefined },
  ],
};

/**
 * @description Finds the page for a path and the values of its `:param` segments.
 * @param type - The department type.
 * @param path - Path below the workspace base, such as `/records/abc`.
 */
export function matchOperationalPage(
  type: DepartmentType,
  path: string
): { page: OperationalPage; params: Record<string, string> } | undefined {
  const parts = path.split('/');
  for (const page of OPERATIONAL_PAGES[type]) {
    const pattern = page.path.split('/');
    if (pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const ok = pattern.every((segment, index) => {
      if (!segment.startsWith(':')) return segment === parts[index];
      if (!parts[index]) return false;
      params[segment.slice(1)] = decodeURIComponent(parts[index]!);
      return true;
    });
    if (ok) return { page, params };
  }
  return undefined;
}

export function findOperationalPage(
  type: DepartmentType,
  path: string
): OperationalPage | undefined {
  return matchOperationalPage(type, path)?.page;
}
