/**
 * @file Which API-backed pages each department type gets, and the permissions they need.
 */
import React, { useMemo } from 'react';
import type { DepartmentType } from '@repo/shared';
import type { ApiClient } from '../../api/http';
import { scopeFor, type ReferenceData } from '../../api/reference-data';
import type { StaffSession } from '../../integration/auth';
import { StaffHeading } from '../StaffPages';
import { can, type LiveContext } from './kit';
import { ExpensesPage } from './ExpensesLive';
import { ReceiptForm, ReceiptLedger } from './ProcurementLive';
import { BatchForm, BatchHistory } from './ProductionLive';
import { TransferIntake } from './TransfersLive';
import { FulfilmentBoard, StockCountPage } from './FulfilmentLive';
import { CreditPage, OrderForm, OrderList } from './ReceptionLive';

export interface OperationalPage {
  path: string;
  /** Sidebar label; omitted for pages reached from another page. */
  label?: string;
  /** Any one of these opens the page. */
  permissions: string[];
  render: (context: LiveContext, data: ReferenceData) => React.ReactElement;
}

const EXPENSES: OperationalPage = {
  path: '/expenses',
  label: 'Petty cash',
  permissions: ['expenses:create', 'expenses:read'],
  render: (context) => <ExpensesPage context={context} />,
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
      path: '/orders/new',
      label: 'New order',
      permissions: ['orders:create'],
      render: (context, data) => (
        <OrderForm context={context} items={data.items ?? []} customers={data.customers ?? []} />
      ),
    },
    {
      path: '/records',
      label: 'Orders & payments',
      permissions: ['orders:read'],
      render: (context) => <OrderList context={context} />,
    },
    {
      path: '/credits',
      label: 'Customer credit',
      permissions: ['customers:ledger:read'],
      render: (context, data) => <CreditPage context={context} customers={data.customers ?? []} />,
    },
    EXPENSES,
  ],
};

export function findOperationalPage(
  type: DepartmentType,
  path: string
): OperationalPage | undefined {
  return OPERATIONAL_PAGES[type].find((p) => p.path === path);
}

export function OperationalContent({
  page,
  api,
  session,
  data,
}: {
  page: OperationalPage;
  api: ApiClient;
  session: StaffSession;
  data: ReferenceData;
}): React.ReactElement {
  const context = useMemo(() => ({ api, session, scope: scopeFor(session) }), [api, session]);
  if (!page.permissions.some((permission) => can(session, permission)))
    return (
      <StaffHeading
        title="Access denied"
        description="Your assigned permissions do not allow this page."
      />
    );
  return page.render(context, data);
}
