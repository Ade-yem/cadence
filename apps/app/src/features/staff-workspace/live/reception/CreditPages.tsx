/**
 * @file Reception credit: who owes the business and for how long, and recording a repayment.
 */
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { getCurrencySymbol, type CreditAccountDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  ButtonLink,
  ChoiceField,
  Columns,
  DataTable,
  EmptyMessage,
  Facts,
  FilterBar,
  MoneyField,
  Notice,
  PageHeader,
  Panel,
  SearchField,
  SelectField,
  TextField,
} from '@repo/ui/kit';
import { formatMoney, isAmount, scaled, unscaled } from '../../../api/decimal';
import { parseCreditAccounts, parseRepayment } from '../../../api/operations';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { plural } from '../common';
import { normalizeName } from './model';

const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

const oldest = ({ oldestUnpaid }: CreditAccountDto): string => {
  if (!oldestUnpaid) return '–';
  const days = daysSince(oldestUnpaid.createdAt);
  return [oldestUnpaid.orderNumber, days === 0 ? 'today' : plural(days, 'day')]
    .filter(Boolean)
    .join(', ');
};

/** Everyone with a balance. An unpaid order already sent is not a debt yet, so it is left out. */
function useDebtors(context: LiveContext) {
  const credit = useResource(context, '/api/v1/credit/accounts', parseCreditAccounts);
  return {
    ...credit,
    accounts: credit.data?.accounts.filter((a) => scaled(a.balance) > 0n) ?? null,
  };
}

export function CreditPage({ context }: { context: LiveContext }): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const { data, accounts, error, reload } = useDebtors(context);
  const [query, setQuery] = useState('');
  const currency = accounts?.[0]?.currency;
  const money = (amount: string) => formatMoney(amount, currency);
  const rows =
    accounts?.filter((a) => normalizeName(a.displayName).includes(normalizeName(query))) ?? null;
  return (
    <>
      <PageHeader
        title="Credit"
        description="Who owes the business, and for how long."
        actions={
          can(context.session, 'repayments:create') &&
          Boolean(accounts?.length) && (
            <ButtonLink to={`${base}/credits/repayment`} tone="primary">
              Record repayment
            </ButtonLink>
          )
        }
      />
      {data && (
        <BalanceLine
          parts={[
            { label: 'Up to 7 days', value: money(data.aging.days0to7) },
            { label: '8 to 14 days', value: money(data.aging.days8to14), sign: '+' },
            { label: '15 to 30 days', value: money(data.aging.days15to30), sign: '+' },
            { label: 'Over 30 days', value: money(data.aging.over30), sign: '+' },
            { label: 'Total owed', value: money(data.total), sign: '=', kind: 'total' },
          ]}
        />
      )}
      <Panel>
        <FilterBar count={rows ? plural(rows.length, 'customer owes', 'customers owe') : undefined}>
          <SearchField label="Customer name" value={query} onChange={setQuery} />
        </FilterBar>
        <DataTable
          label="Credit accounts"
          rows={rows}
          rowKey={(a) => a.customerId}
          rowLink={(a) => `${base}/customers/${a.customerId}`}
          error={error}
          onRetry={reload}
          empty={
            query
              ? {
                  title: `Nobody matching “${query}” owes anything`,
                  action: <Button onClick={() => setQuery('')}>Show everyone</Button>,
                }
              : {
                  title: 'Nobody owes anything',
                  text: 'Customers who buy on credit appear here until they repay.',
                }
          }
          columns={[
            { key: 'name', header: 'Customer', phone: 'title', cell: (a) => a.displayName },
            {
              key: 'oldest',
              header: 'Oldest unpaid',
              phone: 'detail',
              phoneLabel: 'Oldest:',
              cell: oldest,
            },
            {
              key: 'limit',
              header: 'Credit limit',
              numeric: true,
              cell: (a) => formatMoney(a.creditCeiling, a.currency),
            },
            {
              key: 'owes',
              header: 'Owes',
              numeric: true,
              phone: 'value',
              cell: (a) => formatMoney(a.balance, a.currency),
            },
          ]}
        />
      </Panel>
    </>
  );
}

export function RepaymentPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { accounts, error: loadError, reload } = useDebtors(context);
  const [customerId, setCustomerId] = useState(params.get('customer') ?? '');
  const [amount, setAmount] = useState('');
  const [tender, setTender] = useState('CASH');
  const [reference, setReference] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const back = params.get('customer')
    ? { to: `${base}/customers/${params.get('customer')}`, label: 'Customer' }
    : { to: `${base}/credits`, label: 'Credit' };

  if (loadError || accounts?.length === 0)
    return (
      <>
        <PageHeader title="Record repayment" back={back} />
        <Panel>
          {loadError ? (
            <div role="alert">
              <EmptyMessage
                title="Couldn’t load credit accounts"
                action={<Button onClick={reload}>Try again</Button>}
              >
                {loadError}
              </EmptyMessage>
            </div>
          ) : (
            <EmptyMessage title="Nobody owes anything">There is nothing to repay.</EmptyMessage>
          )}
        </Panel>
      </>
    );

  const account = accounts?.find((a) => a.customerId === customerId);
  const money = (value: string) => formatMoney(value, account?.currency);
  const value = amount.trim();
  const valid = isAmount(value);
  const tooMuch = valid && account && scaled(value) > scaled(account.balance);
  const errors = {
    customer: account ? null : 'Choose who is paying',
    amount: !valid
      ? 'Enter an amount above zero, without commas'
      : tooMuch
        ? `This is more than the ${money(account.balance)} they owe`
        : null,
    reference:
      tender === 'TRANSFER' && !reference.trim() ? 'Enter the reference from the bank alert' : null,
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(errors).some(Boolean) || !account) return;
    const saved = await submit(
      `/api/v1/customers/${account.customerId}/repayments`,
      {
        departmentId: session.departmentId,
        amount: value,
        tenderType: tender,
        ...(tender === 'TRANSFER' ? { bankReference: reference.trim() } : {}),
      },
      parseRepayment
    );
    if (!saved) return;
    toast.success(`Repayment of ${money(saved.amount)} saved`);
    navigate(`${base}/customers/${account.customerId}`);
  };

  return (
    <>
      <PageHeader title="Record repayment" back={back} />
      <form onSubmit={save} noValidate aria-label="Record repayment">
        <Columns>
          <Panel padded>
            <SelectField
              label="Customer"
              placeholder={accounts ? 'Choose who is paying' : 'Loading customers…'}
              value={account ? customerId : ''}
              onChange={setCustomerId}
              error={checked ? errors.customer : null}
              options={(accounts ?? []).map((a) => ({
                value: a.customerId,
                label: a.displayName,
              }))}
            />
            <MoneyField
              label="Amount received"
              symbol={getCurrencySymbol(account?.currency ?? 'NGN')}
              value={amount}
              onChange={setAmount}
              hint={account && `Up to ${money(account.balance)}`}
              error={tooMuch || checked ? errors.amount : null}
            />
            <ChoiceField
              label="How they paid"
              value={tender}
              onChange={setTender}
              options={[
                { value: 'CASH', label: 'Cash' },
                { value: 'TRANSFER', label: 'Bank transfer' },
              ]}
            />
            {tender === 'TRANSFER' && (
              <TextField
                label="Transfer reference"
                value={reference}
                maxLength={100}
                onChange={setReference}
                error={checked ? errors.reference : null}
              />
            )}
          </Panel>
          <Panel title="Balance" padded>
            <Facts
              items={[
                { label: 'Owes now', value: account ? money(account.balance) : '–' },
                { label: 'This repayment', value: valid ? money(value) : '–' },
                {
                  label: 'Will owe',
                  value:
                    account && valid && !tooMuch
                      ? money(unscaled(scaled(account.balance) - scaled(value)))
                      : '–',
                  total: true,
                },
              ]}
            />
            {error && <Notice tone="problem" title={error} />}
            <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
              Save repayment
            </Button>
          </Panel>
        </Columns>
      </form>
    </>
  );
}
