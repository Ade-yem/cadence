/**
 * @file Which API-backed pages each department type gets, and the permissions they need.
 */
import React from 'react';
import { Navigate } from 'react-router';
import type { DepartmentType } from '@repo/shared';
import type { ReferenceData } from '../../api/reference-data';
import type { LiveContext } from './kit-hooks';
import { LogsPage } from './LogsPage';
import { BatchesPage } from './production/BatchesPage';
import { RecordBatchPage } from './production/RecordBatchPage';
import { ShiftSummary } from './production/ShiftSummary';
import { StockShiftPage } from './shift/StockShiftPage';
import { FulfilPage } from './dispatch/FulfilPage';
import { IncomingPage } from './dispatch/IncomingPage';
import { DispatchShiftSummary } from './dispatch/ShiftSummary';
import { StockCountPage } from './dispatch/StockCountPage';
import { DispatchStockPage } from './dispatch/StockPage';
import { ManagerCatalogue } from './manager/CataloguePage';
import { CreditLimitsPage } from './manager/CustomersPage';
import { DeliveriesPage } from './manager/DeliveriesPage';
import { FinancesPage } from './manager/FinancesPage';
import { IncidentsPage } from './manager/IncidentsPage';
import { MyShiftPage } from './manager/MyShiftPage';
import { OrdersPage as PurchaseOrdersPage } from './manager/OrdersPage';
import { RaiseOrderPage, RecordDeliveryPage } from './manager/PurchaseForms';
import { AcceptHandoverPage, ShiftsPage } from './manager/ShiftsPage';
import { StockPage } from './manager/StockPage';
import { SuppliersPage } from './manager/SuppliersPage';
import { CustomerProfilePage, CustomersPage } from './reception/CustomersPage';
import { OrdersPage } from './reception/OrdersPage';
import { NewOrderPage } from './reception/NewOrderPage';
import { OrderDetailPage } from './reception/OrderDetailPage';
import { CreditPage, RepaymentPage } from './reception/CreditPages';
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

/** An address from before a page was renamed. */
const moved = (path: string, to: string, permissions: string[]): OperationalPage => ({
  path,
  permissions,
  render: (context) => <Navigate to={`/workspace/${context.session.departmentId}${to}`} replace />,
});

const MANAGER_PAGES: OperationalPage[] = [
  {
    path: '/purchase-orders',
    label: 'Purchasing',
    permissions: ['procurement:read'],
    render: (context) => <PurchaseOrdersPage context={context} />,
  },
  {
    path: '/purchase-orders/new',
    permissions: ['procurement:create'],
    render: (context, data) => (
      <RaiseOrderPage context={context} items={data.items ?? []} suppliers={data.suppliers ?? []} />
    ),
  },
  {
    path: '/deliveries',
    permissions: ['procurement:read'],
    render: (context) => <DeliveriesPage context={context} />,
  },
  {
    path: '/deliveries/new',
    permissions: ['procurement:create'],
    render: (context, data) => (
      <RecordDeliveryPage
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
    render: (context, data) => <StockPage context={context} items={data.items ?? []} />,
  },
  {
    path: '/batches',
    label: 'Batches',
    permissions: ['production:read'],
    render: (context) => <BatchesPage context={context} oversees />,
  },
  {
    path: '/finances',
    label: 'Finances',
    permissions: ['expenses:read'],
    render: (context) => <FinancesPage context={context} />,
  },
  {
    path: '/incidents',
    label: 'Incidents',
    permissions: ['incidents:read'],
    render: (context) => <IncidentsPage context={context} />,
  },
  {
    path: '/shifts',
    label: 'Shifts',
    permissions: ['shifts:read'],
    render: (context) => <ShiftsPage context={context} />,
  },
  {
    path: '/shifts/accept/:departmentId',
    permissions: ['shifts:seal'],
    render: (context, _data, params) => (
      <AcceptHandoverPage context={context} departmentId={params.departmentId!} />
    ),
  },
  {
    path: '/shift',
    permissions: ['shifts:read'],
    render: (context, data) => <MyShiftPage context={context} items={data.items ?? []} />,
  },
  {
    path: '/catalogue',
    label: 'Catalogue',
    permissions: ['items:read'],
    render: (context) => <ManagerCatalogue context={context} />,
  },
  {
    path: '/suppliers',
    label: 'Suppliers',
    permissions: ['suppliers:read'],
    render: (context) => <SuppliersPage context={context} />,
  },
  {
    path: '/customers',
    label: 'Customers',
    permissions: ['customers:read'],
    render: (context) => <CreditLimitsPage context={context} />,
  },
  {
    path: '/history',
    label: 'Logs',
    permissions: ['procurement:read', 'expenses:read', 'inventory:count', 'shifts:read'],
    render: (context) => (
      <LogsPage
        context={context}
        description={`Everything recorded in ${context.session.branchName || 'your branch'}, newest first.`}
        searchLabel="Number, person or reason"
        emptyText="Deliveries, batches, orders, money and shift changes appear here."
        money
        oversees
      />
    ),
  },
  moved('/receipts/new', '/deliveries/new', ['procurement:create']),
  moved('/records', '/deliveries', ['procurement:read']),
  moved('/expenses', '/finances', ['expenses:read']),
];

export const OPERATIONAL_PAGES: Record<DepartmentType, OperationalPage[]> = {
  STORE: MANAGER_PAGES,
  // A "Manager" department opens the Store workspace; see workspaceDepartment().
  MANAGER: MANAGER_PAGES,
  PRODUCTION: [
    {
      path: '/batches/new',
      label: 'Record batch',
      permissions: ['production:create'],
      render: (context) => <RecordBatchPage context={context} />,
    },
    {
      path: '/records',
      label: 'Batch records',
      permissions: ['production:read'],
      render: (context) => <BatchesPage context={context} />,
    },
    {
      path: '/shift',
      label: 'Shift',
      permissions: ['shifts:read'],
      render: (context, data) => (
        <StockShiftPage
          context={context}
          what="materials left"
          items={data.items ?? []}
          summary={(shift) =>
            context.session.permissions.includes('production:read') && (
              <ShiftSummary context={context} shift={shift} />
            )
          }
        />
      ),
    },
    {
      path: '/history',
      label: 'Logs',
      permissions: ['production:read', 'shifts:read'],
      render: (context) => (
        <LogsPage
          context={context}
          description="Batches, transfers and shifts in Production, newest first."
          searchLabel="Batch, product or person"
          emptyText="Batches and shift changes appear here."
        />
      ),
    },
  ],
  DISPATCH: [
    {
      path: '/transfers',
      label: 'Incoming stock',
      permissions: ['transfer:read'],
      render: (context) => <IncomingPage context={context} />,
    },
    {
      path: '/fulfilment',
      label: 'Orders to fulfil',
      permissions: ['fulfillment:read'],
      render: (context) => <FulfilPage context={context} />,
    },
    {
      path: '/stock',
      label: 'Stock',
      permissions: ['inventory:read'],
      render: (context) => <DispatchStockPage context={context} />,
    },
    {
      path: '/counts',
      permissions: ['inventory:count'],
      render: (context, data) => <StockCountPage context={context} items={data.items ?? []} />,
    },
    {
      path: '/shift',
      label: 'Shift',
      permissions: ['shifts:read'],
      render: (context, data) => (
        <StockShiftPage
          context={context}
          what="finished goods"
          blind
          items={data.items ?? []}
          summary={(shift) =>
            context.session.permissions.includes('fulfillment:read') && (
              <DispatchShiftSummary context={context} shift={shift} />
            )
          }
        />
      ),
    },
    {
      path: '/history',
      label: 'Logs',
      permissions: ['transfer:accept', 'fulfillment:read', 'shifts:read'],
      render: (context) => (
        <LogsPage
          context={context}
          description="Counts, fulfilled orders and shifts in Dispatch, newest first."
          searchLabel="Transfer, order or person"
          emptyText="Accepted batches, fulfilled orders and shift changes appear here."
        />
      ),
    },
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
      render: (context, data, params) => (
        <OrderDetailPage context={context} id={params.id!} customers={data.customers ?? []} />
      ),
    },
    {
      path: '/credits',
      label: 'Credit',
      permissions: ['customers:ledger:read'],
      render: (context) => <CreditPage context={context} />,
    },
    {
      path: '/credits/repayment',
      permissions: ['repayments:create'],
      render: (context) => <RepaymentPage context={context} />,
    },
    {
      // Older links. A customer and their credit are one page now.
      path: '/credits/:id',
      permissions: ['customers:ledger:read'],
      render: (context, _data, params) => (
        <Navigate
          to={`/workspace/${context.session.departmentId}/customers/${params.id!}`}
          replace
        />
      ),
    },
    {
      path: '/customers',
      label: 'Customers',
      permissions: ['customers:read'],
      render: (context) => <CustomersPage context={context} />,
    },
    {
      path: '/customers/:id',
      permissions: ['customers:read'],
      render: (context, data, params) => (
        <CustomerProfilePage
          key={params.id}
          context={context}
          customers={data.customers ?? []}
          id={params.id!}
        />
      ),
    },
    {
      path: '/shift',
      label: 'Shift',
      permissions: ['shifts:read'],
      render: (context, data) => (
        <ReceptionShiftPage
          context={context}
          currency={data.items?.find((i) => i.currency)?.currency ?? undefined}
        />
      ),
    },
    {
      path: '/history',
      label: 'Logs',
      permissions: ['shifts:read', 'expenses:read'],
      render: (context) => (
        <LogsPage
          context={context}
          description="What Reception recorded, newest first."
          searchLabel="Order, customer or person"
          emptyText="Orders, payments and shift changes appear here."
          money
        />
      ),
    },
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
