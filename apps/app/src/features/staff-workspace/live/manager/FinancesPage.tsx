/** @file One day's money: what came in, what went out, and where Reception's cash went. */
import React, { useMemo, useState } from 'react';
import { DEFAULT_CURRENCY, type CashTrailDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  DataTable,
  DayField,
  FilterBar,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SelectField,
} from '@repo/ui/kit';
import { formatMoney } from '../../../api/decimal';
import { parseFinanceMovement, parseFinanceSummary } from '../../../api/operations';
import { CashHandedToYou } from '../CashHandedToYou';
import { dayKey, dayRange, fromKey, isDayKey, longDay, whenExactly } from '../common';
import { can, usePagedList, useResource, type LiveContext } from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { MoneyDrawer, MoneyStatus, RecordMoneyDrawer } from './MoneyDrawers';
import { moneyAmount, moneyText } from './model';

const PAGE_SIZE = 25;

function CashTrail({
  trail,
  money,
  past,
}: {
  trail: CashTrailDto;
  money: (amount: string) => string;
  past: boolean;
}) {
  return (
    <Panel title="Where Reception’s cash went" padded>
      <BalanceLine
        parts={[
          { label: 'Opening float', value: money(trail.openingFloat) },
          { label: 'Cash taken', value: money(trail.cashTaken), sign: '+' },
          { label: 'Paid out', value: money(trail.paidOut), sign: '−' },
          { label: 'Given to someone', value: money(trail.givenToSomeone), sign: '−' },
          {
            label: past ? 'Left in the drawer' : 'In the drawer now',
            value: money(trail.left),
            sign: '=',
            kind: 'total',
          },
        ]}
      />
    </Panel>
  );
}

export function FinancesPage({ context }: { context: LiveContext }): React.ReactElement {
  const [params, setParams] = useAddress();
  const [today] = useState(() => dayKey(new Date()));
  const asked = params.get('day');
  const day = isDayKey(asked) && asked <= today ? asked : today;
  const direction = params.get('type') ?? '';
  const [method, setMethod] = useState('');
  const recording = params.get('record');
  const openId = params.get('open');
  const range = useMemo(() => dayRange(day), [day]);
  const [page, setPage] = usePageOf(`${day}|${direction}|${method}`);
  const summary = useResource(
    context,
    `/api/v1/finances/summary?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
    parseFinanceSummary
  );
  const list = usePagedList(context, '/api/v1/finances/movements', parseFinanceMovement, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ ...range, direction: direction || undefined, method: method || undefined }),
      [range, direction, method]
    ),
  });
  const totals = summary.data;
  const currency = totals?.currency ?? DEFAULT_CURRENCY;
  const money = (amount: string) => formatMoney(amount, currency);
  const records = can(context.session, 'expenses:create');
  const refresh = () => {
    summary.reload();
    list.reload();
  };
  const row = list.rows?.find((r) => r.id === openId);

  return (
    <>
      <PageHeader
        title="Finances"
        description={`All money in and out of ${context.session.branchName ?? 'your branch'}.`}
        actions={
          <>
            {can(context.session, 'expenses:approve') && (
              <Button onClick={() => setParams({ record: 'in' })}>Record money in</Button>
            )}
            {records && (
              <Button tone="primary" onClick={() => setParams({ record: 'out' })}>
                Record money out
              </Button>
            )}
          </>
        }
      />
      <CashHandedToYou context={context} onConfirmed={refresh} />
      <div className="cd-day-bar">
        <DayField
          value={day}
          today={today}
          max={today}
          onChange={(next) => setParams({ day: next === today ? null : next })}
        />
        <span>{day === today ? 'Today' : longDay(fromKey(day))}</span>
      </div>
      {summary.error && (
        <Notice
          tone="problem"
          title="Couldn’t add up the day"
          action={<Button onClick={summary.reload}>Try again</Button>}
        >
          {summary.error}
        </Notice>
      )}
      {totals && (
        <>
          <BalanceLine
            parts={[
              { label: 'Order payments', value: money(totals.orderPayments) },
              { label: 'Repayments', value: money(totals.repayments), sign: '+' },
              { label: 'Other income', value: money(totals.otherIncome), sign: '+' },
              { label: 'Paid out', value: money(totals.paidOut), sign: '−' },
              {
                label: day === today ? 'Net today' : 'Net for the day',
                value: money(totals.net),
                sign: '=',
                kind: 'total',
              },
            ]}
          />
          {totals.cashTrail && (
            <CashTrail trail={totals.cashTrail} money={money} past={day !== today} />
          )}
        </>
      )}
      <Panel title="Every movement">
        <FilterBar>
          <SelectField
            label="Type"
            hideLabel
            value={direction}
            onChange={(value) => setParams({ type: value })}
            options={[
              { value: '', label: 'Money in and out' },
              { value: 'IN', label: 'Money in' },
              { value: 'OUT', label: 'Money out' },
            ]}
          />
          <SelectField
            label="Method"
            hideLabel
            value={method}
            onChange={setMethod}
            options={[
              { value: '', label: 'Cash and transfer' },
              { value: 'CASH', label: 'Cash' },
              { value: 'TRANSFER', label: 'Transfer' },
            ]}
          />
        </FilterBar>
        <DataTable
          label="Money records"
          rows={list.rows}
          rowKey={(r) => r.id}
          onOpen={(r) => setParams({ open: r.id })}
          error={list.error}
          onRetry={list.reload}
          empty={
            direction || method
              ? {
                  title: 'Nothing like that on this day',
                  action: (
                    <Button
                      onClick={() => {
                        setMethod('');
                        setParams({ type: null });
                      }}
                    >
                      Show every movement
                    </Button>
                  ),
                }
              : {
                  title: 'No money recorded on this day',
                  text: 'Order payments, repayments, income and spending all appear here.',
                }
          }
          columns={[
            { key: 'what', header: 'What', phone: 'title', cell: (r) => moneyText(r).title },
            {
              key: 'details',
              header: 'Details',
              phone: 'detail',
              cell: (r) => moneyText(r).detail,
            },
            {
              key: 'time',
              header: 'Time',
              phone: 'status',
              cell: (r) => MoneyStatus({ row: r }) ?? whenExactly(r.at),
            },
            {
              key: 'amount',
              header: 'Amount',
              numeric: true,
              phone: 'value',
              cell: moneyAmount,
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
      {(recording === 'out' && records) ||
      (recording === 'in' && can(context.session, 'expenses:approve')) ? (
        <RecordMoneyDrawer
          key={recording}
          context={context}
          direction={recording}
          currency={currency}
          onClose={() => setParams({ record: null })}
          onSaved={() => {
            // What was just recorded is on today's list.
            setParams({ record: null, day: null });
            refresh();
          }}
        />
      ) : null}
      {row && (
        <MoneyDrawer
          key={row.id}
          context={context}
          row={row}
          onClose={() => setParams({ open: null })}
          onChanged={() => {
            setParams({ open: null });
            refresh();
          }}
        />
      )}
    </>
  );
}
