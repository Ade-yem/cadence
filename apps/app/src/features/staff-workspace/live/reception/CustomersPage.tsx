/**
 * @file Reception customers: the directory, and one customer with their credit and orders.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import type { ApiCustomer } from '@repo/ui/api/contracts';
import { parseCustomer } from '@repo/ui/api/contracts';
import type { CustomerLedgerDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  ButtonLink,
  DataTable,
  EmptyMessage,
  FilterBar,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  type Column,
} from '@repo/ui/kit';
import { formatMoney, scaled } from '../../../api/decimal';
import { parseCreditAccounts, parseCustomerLedger, parseOrder } from '../../../api/operations';
import { can, useDebounced, usePagedList, useResource, type LiveContext } from '../kit-hooks';
import { AddCustomerDrawer } from './AddCustomerDrawer';
import { plural, whenExactly } from '../common';
import { CUSTOMER_ORDER_COLUMNS } from './common';
import { creditLeft } from './model';

const NOTHING_OWED = { balance: '0', unpaidSentOrders: '0' };

export function CustomersPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [adding, setAdding] = useState(false);
  const search = useDebounced(query.trim());
  const list = usePagedList(context, '/api/v1/customers', parseCustomer, {
    page: pageNumber,
    params: { status: 'ACTIVE', search: search || undefined },
  });
  const seesCredit = can(session, 'customers:ledger:read');
  const credit = useResource(context, '/api/v1/credit/accounts', parseCreditAccounts, seesCredit);
  const accountOf = (customer: ApiCustomer) =>
    credit.data?.accounts.find((a) => a.customerId === customer.id) ?? NOTHING_OWED;
  const money = (amount: string, customer: ApiCustomer) =>
    formatMoney(amount, customer.currency ?? undefined);
  const hasLimit = (customer: ApiCustomer) => scaled(customer.creditCeiling ?? '0') > 0n;

  const columns: Column<ApiCustomer>[] = [
    { key: 'name', header: 'Customer', phone: 'title', cell: (c) => c.displayName },
    { key: 'phone', header: 'Phone', phone: 'detail', cell: (c) => c.phone ?? '–' },
    ...(seesCredit
      ? ([
          {
            key: 'limit',
            header: 'Credit limit',
            numeric: true,
            cell: (c) => (hasLimit(c) ? money(c.creditCeiling!, c) : 'No credit'),
          },
          {
            key: 'left',
            header: 'Can still use',
            numeric: true,
            cell: (c) =>
              !credit.data || !hasLimit(c)
                ? '–'
                : money(creditLeft(c.creditCeiling, accountOf(c)), c),
          },
          {
            key: 'owes',
            header: 'Owes',
            numeric: true,
            phone: 'value',
            cell: (c) => (credit.data ? money(accountOf(c).balance, c) : '–'),
          },
        ] satisfies Column<ApiCustomer>[])
      : []),
  ];
  const add = can(session, 'customers:manage') && (
    <Button tone="primary" icon={<Plus size={18} />} onClick={() => setAdding(true)}>
      Add customer
    </Button>
  );

  return (
    <>
      <PageHeader title="Customers" actions={add} />
      {credit.error && (
        <Notice
          tone="problem"
          title="Couldn’t load what customers owe"
          action={<Button onClick={credit.reload}>Try again</Button>}
        />
      )}
      <Panel>
        <FilterBar
          count={list.pageInfo ? plural(list.pageInfo.totalRecords, 'customer') : undefined}
        >
          <SearchField
            label="Name or phone"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPageNumber(1);
            }}
          />
        </FilterBar>
        <DataTable
          label="Customers"
          columns={columns}
          rows={list.rows}
          rowKey={(c) => c.id}
          rowLink={(c) => `${base}/customers/${c.id}`}
          error={list.error}
          onRetry={list.reload}
          empty={
            search
              ? {
                  title: `No customers match “${search}”`,
                  text: 'Check the spelling, or add them as a new customer.',
                  action: <Button onClick={() => setQuery('')}>Show all customers</Button>,
                }
              : {
                  title: 'No customers yet',
                  text: 'Add the shops and cafes that order often or buy on credit.',
                }
          }
        />
        {list.pageInfo && (
          <Pager
            page={list.pageInfo.page}
            pageSize={list.pageInfo.pageSize}
            total={list.pageInfo.totalRecords}
            onPage={setPageNumber}
          />
        )}
      </Panel>
      {adding && (
        <AddCustomerDrawer
          context={context}
          onClose={() => setAdding(false)}
          onAdded={(created) => navigate(`${base}/customers/${created.id}`)}
        />
      )}
    </>
  );
}

type Entry = CustomerLedgerDto['data'][number];
const entryName = (entry: Entry): string => {
  if (entry.entryType === 'REPAYMENT')
    return entry.tenderType === 'TRANSFER' ? 'Repayment, bank transfer' : 'Repayment, cash';
  const order = entry.orderNumber ?? 'Order';
  return entry.entryType === 'REVERSAL' ? `${order} cancelled` : order;
};

export function CustomerProfilePage({
  context,
  customers,
  id,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
  id: string;
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const back = { to: `${base}/customers`, label: 'Customers' };
  const customer = customers.find((c) => c.id === id);
  const seesCredit = can(session, 'customers:ledger:read');
  const account = useResource(
    context,
    `/api/v1/customers/${id}/ledger`,
    parseCustomerLedger,
    Boolean(customer) && seesCredit
  );
  const [older, setOlder] = useState<CustomerLedgerDto | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [ordersPage, setOrdersPage] = useState(1);
  const orders = usePagedList(context, '/api/v1/orders', parseOrder, {
    page: ordersPage,
    pageSize: 10,
    params: { customerId: id },
    enabled: Boolean(customer) && can(session, 'orders:read'),
  });

  if (!customer)
    return (
      <>
        <PageHeader title="Customer" back={back} />
        <Panel>
          <EmptyMessage title="Customer not found">
            They may have been removed, or belong to another business.
          </EmptyMessage>
        </Panel>
      </>
    );

  const money = (amount: string) => formatMoney(amount, customer.currency ?? undefined);
  const limit = customer.creditCeiling ?? '0';
  const entries = account.data ? [...account.data.data, ...(older?.data ?? [])] : null;
  const nextCursor = older ? older.page.nextCursor : account.data?.page.nextCursor;
  const showOlder = async () => {
    if (!nextCursor) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = parseCustomerLedger(
        await context.api.request(
          `/api/v1/customers/${id}/ledger?cursor=${encodeURIComponent(nextCursor)}`,
          { scope: context.scope }
        )
      );
      setOlder((now) => ({ ...page, data: [...(now?.data ?? []), ...page.data] }));
    } catch (error) {
      setOlderError(error instanceof Error ? error.message : 'Could not load older entries.');
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <>
      <PageHeader
        title={customer.displayName}
        back={back}
        description={[customer.phone, customer.email].filter(Boolean).join(', ') || undefined}
        actions={
          <>
            {can(session, 'repayments:create') &&
              account.data &&
              scaled(account.data.balance) > 0n && (
                <ButtonLink to={`${base}/credits/repayment?customer=${id}`}>
                  Record repayment
                </ButtonLink>
              )}
            {can(session, 'orders:create') && (
              <ButtonLink to={`${base}/orders/new?customer=${id}`} tone="primary">
                New order
              </ButtonLink>
            )}
          </>
        }
      />
      {seesCredit && account.data && (
        <BalanceLine
          parts={[
            { label: 'Credit limit', value: money(limit) },
            { label: 'Owes', value: money(account.data.balance), sign: '−' },
            { label: 'Sent, not yet paid', value: money(account.data.unpaidSentOrders), sign: '−' },
            {
              label: 'Can still use',
              value: money(creditLeft(limit, account.data)),
              sign: '=',
              kind: 'total',
            },
          ]}
        />
      )}
      {seesCredit && (
        <Panel title="Credit history">
          <DataTable
            label="Credit history"
            rows={entries}
            rowKey={(entry) => entry.id}
            error={account.error}
            onRetry={account.reload}
            empty={{ title: 'No credit used', text: 'Credit sales and repayments appear here.' }}
            columns={[
              { key: 'entry', header: 'Entry', phone: 'title', cell: entryName },
              {
                key: 'date',
                header: 'Date',
                phone: 'detail',
                cell: (entry) => whenExactly(entry.createdAt),
              },
              {
                key: 'charged',
                header: 'Charged',
                numeric: true,
                phone: 'value',
                cell: (entry) => (scaled(entry.amount) > 0n ? money(entry.amount) : ''),
              },
              {
                key: 'repaid',
                header: 'Taken off',
                numeric: true,
                phone: 'value',
                cell: (entry) =>
                  scaled(entry.amount) < 0n ? money(entry.amount.replace('-', '')) : '',
              },
              {
                key: 'balance',
                header: 'Balance',
                numeric: true,
                phone: 'status',
                phoneLabel: 'Balance',
                cell: (entry) => money(entry.runningBalance),
              },
            ]}
          />
          {(nextCursor || olderError) && (
            <div className="cd-pad">
              {olderError && <Notice tone="problem" title={olderError} />}
              <Button busy={loadingOlder} busyLabel="Loading…" onClick={() => void showOlder()}>
                Show older entries
              </Button>
            </div>
          )}
        </Panel>
      )}
      {can(session, 'orders:read') && (
        <Panel title="Orders">
          <DataTable
            label="Orders"
            columns={CUSTOMER_ORDER_COLUMNS}
            rows={orders.rows}
            rowKey={(order) => order.id}
            rowLink={(order) => `${base}/records/${order.id}`}
            error={orders.error}
            onRetry={orders.reload}
            empty={{ title: 'No orders yet', text: 'This customer has not ordered.' }}
          />
          {orders.pageInfo && (
            <Pager
              page={orders.pageInfo.page}
              pageSize={orders.pageInfo.pageSize}
              total={orders.pageInfo.totalRecords}
              onPage={setOrdersPage}
            />
          )}
        </Panel>
      )}
    </>
  );
}
