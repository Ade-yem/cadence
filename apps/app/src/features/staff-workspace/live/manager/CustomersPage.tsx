/** @file Customers, what each owes and how much they may owe. */
import React, { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DEFAULT_CURRENCY, getCurrencySymbol, type CreditAccountDto } from '@repo/shared';
import { parseCustomer, record, text, type ApiCustomer } from '@repo/ui/api/contracts';
import {
  Button,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  Shortfall,
} from '@repo/ui/kit';
import { formatMoney, formatQuantity, isAmount, scaled, unscaled } from '../../../api/decimal';
import { parseCreditAccounts } from '../../../api/operations';
import {
  can,
  useDebounced,
  useOnline,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { usePageOf } from '../page-state';

const PAGE_SIZE = 25;
const NOTHING = '0.0000';
/** The most the owner lets anyone owe. */
const parseMost = (value: unknown): string =>
  text(record(record(value).credit).maxCustomerCreditCeiling);

/** What is left of a limit once debts and unpaid orders already out are taken off. */
const leftOf = (limit: string, account?: CreditAccountDto): string => {
  const left =
    scaled(limit) - scaled(account?.balance ?? '0') - scaled(account?.unpaidSentOrders ?? '0');
  return unscaled(left > 0n ? left : 0n);
};

function LimitDrawer({
  context,
  customer,
  account,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  customer: ApiCustomer;
  account: CreditAccountDto | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const now = customer.creditCeiling ?? NOTHING;
  const currency = customer.currency ?? DEFAULT_CURRENCY;
  const money = (amount: string) => formatMoney(amount, currency);
  const [limit, setLimit] = useState(formatQuantity(now));
  const [checked, setChecked] = useState(false);
  const most = useResource(context, '/api/v1/tenants/current/settings', parseMost);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const value = limit.trim();
  const valid = isAmount(value, { allowZero: true });
  const above = valid && most.data !== null && scaled(value) > scaled(most.data);
  const none = most.data !== null && scaled(most.data) === 0n;
  const manages = can(context.session, 'customers:credit:manage');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valid || above) return;
    const saved = await submit(
      `/api/v1/customers/${customer.id}`,
      {
        creditCeiling: value,
        ...(customer.updatedAt ? { expectedUpdatedAt: customer.updatedAt } : {}),
      },
      parseCustomer,
      'PATCH'
    );
    if (!saved) return;
    toast.success(`${saved.displayName} can now owe up to ${money(value)}`);
    onSaved();
  };
  // Shown once the maximum is known, so a field nobody may use never flashes up.
  const editable = manages && most.data !== null && !none;

  return (
    <Modal
      open
      placement="side"
      title={customer.displayName}
      description={customer.phone ?? undefined}
      busy={busy}
      onClose={onClose}
      footer={
        editable && (
          <ModalFooter>
            <Button onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
              Save limit
            </Button>
          </ModalFooter>
        )
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <Facts
          items={[
            { label: 'Limit now', value: money(now) },
            { label: 'Owes', value: money(account?.balance ?? NOTHING) },
            ...(account && scaled(account.unpaidSentOrders) > 0n
              ? [{ label: 'Unpaid orders already sent', value: money(account.unpaidSentOrders) }]
              : []),
          ]}
        />
        {most.error && (
          <Notice
            tone="problem"
            title="Couldn’t load the most your business allows"
            action={<Button onClick={most.reload}>Try again</Button>}
          />
        )}
        {none && (
          <Notice title="Your business does not give credit yet">
            The owner sets the most any customer may owe in Settings. You can give limits after
            that.
          </Notice>
        )}
        {editable && (
          <>
            <MoneyField
              label="New credit limit"
              symbol={getCurrencySymbol(currency)}
              value={limit}
              onChange={setLimit}
              hint={most.data ? `Up to ${money(most.data)}. Use 0 to stop credit.` : undefined}
              error={
                above
                  ? `The most your business allows is ${money(most.data!)}. The owner can change that in Settings.`
                  : checked && !valid
                    ? 'Enter an amount, without commas'
                    : null
              }
            />
            <Facts
              items={[
                {
                  label: 'Can still use',
                  value: valid && !above ? money(leftOf(value, account)) : '–',
                  total: true,
                },
              ]}
            />
          </>
        )}
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function CreditLimitsPage({ context }: { context: LiveContext }): React.ReactElement {
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(search);
  const [open, setOpen] = useState<ApiCustomer | null>(null);
  const owes = can(context.session, 'customers:ledger:read');
  const list = usePagedList(context, '/api/v1/customers', parseCustomer, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ status: 'ACTIVE', search: search || undefined, sort: 'displayName', order: 'asc' }),
      [search]
    ),
  });
  const credit = useResource(context, '/api/v1/credit/accounts', parseCreditAccounts, owes);
  const accountOf = (customer: ApiCustomer) =>
    credit.data?.accounts.find((account) => account.customerId === customer.id);
  const money = (amount: string, customer: ApiCustomer) =>
    formatMoney(amount, customer.currency ?? undefined);
  return (
    <>
      <PageHeader title="Customers" description="Set how much each customer may owe." />
      {credit.error && (
        <Notice
          tone="problem"
          title="Couldn’t load what customers owe"
          action={<Button onClick={credit.reload}>Try again</Button>}
        />
      )}
      <Panel>
        <FilterBar>
          <SearchField label="Name or phone" value={query} onChange={setQuery} />
        </FilterBar>
        <DataTable
          label="Customers"
          // What they owe comes separately; showing nothing owed first would be wrong.
          rows={owes && !credit.settled ? null : list.rows}
          rowKey={(customer) => customer.id}
          onOpen={setOpen}
          error={list.error}
          onRetry={list.reload}
          empty={
            search
              ? {
                  title: `Nothing matches “${search}”`,
                  action: <Button onClick={() => setQuery('')}>Show all customers</Button>,
                }
              : { title: 'No customers yet', text: 'Reception adds them when they order.' }
          }
          columns={[
            { key: 'name', header: 'Customer', phone: 'title', cell: (c) => c.displayName },
            { key: 'phone', header: 'Phone', phone: 'detail', cell: (c) => c.phone ?? '–' },
            ...(credit.data
              ? [
                  {
                    key: 'owes',
                    header: 'Owes',
                    numeric: true,
                    phone: 'status' as const,
                    phoneLabel: 'Owes',
                    cell: (c: ApiCustomer) => money(accountOf(c)?.balance ?? NOTHING, c),
                  },
                  {
                    key: 'left',
                    header: 'Can still use',
                    numeric: true,
                    cell: (c: ApiCustomer) => {
                      const limit = c.creditCeiling ?? NOTHING;
                      const left = leftOf(limit, accountOf(c));
                      return left === NOTHING && limit !== NOTHING ? (
                        <Shortfall>{money(left, c)}</Shortfall>
                      ) : (
                        money(left, c)
                      );
                    },
                  },
                ]
              : []),
            {
              key: 'limit',
              header: 'Credit limit',
              numeric: true,
              phone: 'value',
              phoneLabel: 'Limit',
              cell: (c) => money(c.creditCeiling ?? NOTHING, c),
            },
          ]}
        />
        {list.pageInfo && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={setPage}
          />
        )}
      </Panel>
      {open && (
        <LimitDrawer
          key={open.id}
          context={context}
          customer={open}
          account={accountOf(open)}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
