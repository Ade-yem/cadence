/** @file The manager's day: what needs a decision, who is on duty, today's money and goods to come. */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CashExpenseDto, IncidentDto } from '@repo/shared';
import {
  Button,
  ButtonLink,
  Columns,
  EmptyMessage,
  Facts,
  PageHeader,
  Panel,
  WorkList,
  type WorkItem,
} from '@repo/ui/kit';
import { formatMoney, scaled, unscaled } from '../../../api/decimal';
import {
  parseExpense,
  parseFinanceSummary,
  parseIncident,
  parseInventoryBalance,
  parsePurchasingSummary,
} from '../../../api/operations';
import { ConfirmCashDrawer, cashWork, useCashForMe } from '../CashHandedToYou';
import {
  dayKey,
  dayRange,
  greeting,
  longDay,
  measure,
  parseMembership,
  plural,
  startOfDay,
  whenExactly,
} from '../common';
import { can, usePagedList, useResource, type LiveContext } from '../kit-hooks';
import { categoryName } from '../reception/CashOutDrawer';
import { IncidentDrawer } from './IncidentsPage';
import { MoneyDrawer, asMovement } from './MoneyDrawers';
import { incidentText } from './model';
import { StillToCome, base } from './purchasing';
import { AssignDrawer, DutyTable, useDuty, type Opening } from './shifts';
import { LatestHandovers } from './ShiftsPage';

/** How many of each kind of work are listed before the page they are on takes over. */
const SHOWN = 4;
type Drawer =
  | { kind: 'cash'; expense: CashExpenseDto }
  | { kind: 'spending'; expense: CashExpenseDto }
  | { kind: 'incident'; incident: IncidentDto }
  | { kind: 'assign'; opening: Opening };

function MoneyToday({ context }: { context: LiveContext }) {
  const [range] = useState(() => dayRange(dayKey(new Date())));
  const { data, error, reload } = useResource(
    context,
    `/api/v1/finances/summary?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
    parseFinanceSummary
  );
  const money = (amount: string) => formatMoney(amount, data?.currency);
  return (
    <Panel
      title="Money today"
      aside={<Link to={`${base(context)}/finances`}>Finances</Link>}
      padded={!error}
    >
      {error ? (
        <div role="alert">
          <EmptyMessage
            title="Couldn’t add up today"
            action={<Button onClick={reload}>Try again</Button>}
          >
            {error}
          </EmptyMessage>
        </div>
      ) : !data ? (
        <p role="status">Adding up today…</p>
      ) : (
        <Facts
          items={[
            {
              label: 'In',
              value: money(
                unscaled(
                  scaled(data.orderPayments) + scaled(data.repayments) + scaled(data.otherIncome)
                )
              ),
            },
            { label: 'Out', value: money(data.paidOut) },
            { label: 'Net', value: money(data.net), total: true },
          ]}
        />
      )}
    </Panel>
  );
}

export function ManagerOverview({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const at = base(context);
  const [now] = useState(() => new Date());
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const seesMoney = can(session, 'expenses:read');
  const approves = can(session, 'expenses:approve');
  const seesIncidents = can(session, 'incidents:read');
  const seesStock = can(session, 'inventory:raw:read');
  const buys = can(session, 'procurement:create');
  const seesOrders = can(session, 'procurement:read');
  const seesShifts = can(session, 'shifts:read');

  const cash = useCashForMe(context, seesMoney);
  const me = useResource(context, '/api/v1/me', parseMembership, approves);
  const spending = usePagedList(context, '/api/v1/expenses', parseExpense, {
    params: useMemo(() => ({ status: 'PENDING_APPROVAL' }), []),
    enabled: approves && seesMoney,
  });
  const incidents = usePagedList(context, '/api/v1/incidents', parseIncident, {
    pageSize: SHOWN,
    params: useMemo(() => ({ from: startOfDay() }), []),
    enabled: seesIncidents,
  });
  const low = usePagedList(context, '/api/v1/inventory/balances', parseInventoryBalance, {
    pageSize: SHOWN,
    params: useMemo(
      () => ({ departmentId: session.departmentId, itemType: 'RAW_MATERIAL', low: 'true' }),
      [session.departmentId]
    ),
    enabled: seesStock,
  });
  const [today] = useState(() => startOfDay());
  const toCome = useResource(
    context,
    `/api/v1/procurement/purchase-orders/summary?from=${encodeURIComponent(today)}`,
    parsePurchasingSummary,
    seesOrders
  );

  const sources = [cash, spending, incidents, low];
  const failed = sources.map((s) => (s.forbidden ? null : s.error)).find(Boolean);
  const loading = sources.some((s) => s.loading && !s.rows);
  // Someone's own spending waits for another approver, so it is not their work.
  const pending = (spending.rows ?? []).filter((e) => e.createdByMembershipId !== me.data);
  const more = (
    id: string,
    list: { rows: unknown[] | null; pageInfo: { totalRecords: number } | null },
    title: (count: number) => string,
    to: string
  ): WorkItem[] => {
    const rest = (list.pageInfo?.totalRecords ?? 0) - SHOWN;
    return rest > 0
      ? [{ id, title: title(rest), action: <ButtonLink to={to}>See all</ButtonLink> }]
      : [];
  };
  const work: WorkItem[] = [
    ...cash.waiting.map((e) => cashWork(e, (expense) => setDrawer({ kind: 'cash', expense }))),
    ...pending.slice(0, SHOWN).map((expense): WorkItem => {
      const title = `Approve ${formatMoney(expense.amount, expense.currency)}: ${expense.reason}`;
      return {
        id: expense.id,
        title,
        detail: `${categoryName(expense.category)}, asked by ${expense.createdByName ?? 'Staff'} ${whenExactly(expense.createdAt)}`,
        action: (
          <Button
            aria-label={`Review: ${title}`}
            onClick={() => setDrawer({ kind: 'spending', expense })}
          >
            Review
          </Button>
        ),
      };
    }),
    ...(pending.length > SHOWN
      ? [
          {
            id: 'more-spending',
            title: `${pending.length - SHOWN} more to approve`,
            action: <ButtonLink to={`${at}/finances?type=OUT`}>See all</ButtonLink>,
          },
        ]
      : []),
    ...(incidents.rows ?? []).map((incident): WorkItem => {
      const { title, figures } = incidentText(incident);
      return {
        id: incident.id,
        title,
        detail: figures,
        action: (
          <Button
            aria-label={`Review: ${title}`}
            onClick={() => setDrawer({ kind: 'incident', incident })}
          >
            Review
          </Button>
        ),
      };
    }),
    ...more(
      'more-incidents',
      incidents,
      (count) => `${plural(count, 'more incident')} today`,
      `${at}/incidents`
    ),
    ...(low.rows ?? []).map((row): WorkItem => ({
      id: `low-${row.itemId}`,
      title:
        scaled(row.quantity) > 0n
          ? `${row.itemName} is low: ${measure(row.quantity, row.uom)} left`
          : `${row.itemName} has run out`,
      detail: row.reorderLevel
        ? `You asked to be told at ${measure(row.reorderLevel, row.uom)}`
        : undefined,
      action: buys && (
        <ButtonLink
          to={`${at}/purchase-orders/new?item=${row.itemId}`}
          aria-label={`Order ${row.itemName}`}
        >
          Order
        </ButtonLink>
      ),
    })),
    ...more(
      'more-low',
      low,
      (count) => `${plural(count, 'more material is', 'more materials are')} low`,
      `${at}/stock?show=low`
    ),
  ];
  const close = () => setDrawer(null);

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${session.displayName}`}
        description={longDay(now)}
        actions={
          <>
            {can(session, 'expenses:create') && (
              <ButtonLink to={`${at}/finances?record=out`}>Record money</ButtonLink>
            )}
            {buys && (
              <ButtonLink to={`${at}/deliveries/new`} tone="primary">
                Record delivery
              </ButtonLink>
            )}
          </>
        }
      />
      <Panel title="Waiting for you">
        {failed ? (
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load your work"
              action={<Button onClick={() => sources.forEach((s) => s.reload())}>Try again</Button>}
            >
              {failed}
            </EmptyMessage>
          </div>
        ) : loading ? (
          <p role="status" className="cd-pad">
            Loading your work…
          </p>
        ) : work.length ? (
          <WorkList items={work} />
        ) : (
          <EmptyMessage title="Nothing is waiting">
            Approvals, stock differences and low materials appear here.
          </EmptyMessage>
        )}
      </Panel>
      {seesShifts && <OnDuty context={context} drawer={drawer} setDrawer={setDrawer} />}
      {(seesMoney || seesOrders) && (
        <Columns even>
          {seesMoney && <MoneyToday context={context} />}
          {seesOrders && (
            <Panel
              title="Still to be delivered"
              aside={<Link to={`${at}/purchase-orders`}>Purchasing</Link>}
            >
              <StillToCome
                context={context}
                summary={toCome.data}
                error={toCome.error}
                onRetry={toCome.reload}
                limit={5}
              />
            </Panel>
          )}
        </Columns>
      )}
      {seesShifts && <LatestHandovers context={context} />}
      {drawer?.kind === 'cash' && (
        <ConfirmCashDrawer
          context={context}
          expense={drawer.expense}
          onClose={close}
          onDecided={() => {
            close();
            cash.reload();
          }}
        />
      )}
      {drawer?.kind === 'spending' && (
        <MoneyDrawer
          context={context}
          row={asMovement(drawer.expense)}
          onClose={close}
          onChanged={() => {
            close();
            spending.reload();
          }}
        />
      )}
      {drawer?.kind === 'incident' && (
        <IncidentDrawer context={context} incident={drawer.incident} onClose={close} />
      )}
    </>
  );
}

function OnDuty({
  context,
  drawer,
  setDrawer,
}: {
  context: LiveContext;
  drawer: Drawer | null;
  setDrawer: (drawer: Drawer | null) => void;
}) {
  const duty = useDuty(context);
  return (
    <Panel title="On duty now" aside={<Link to={`${base(context)}/shifts`}>Manage shifts</Link>}>
      <DutyTable
        context={context}
        duty={duty}
        onAssign={(opening) => setDrawer({ kind: 'assign', opening })}
      />
      {drawer?.kind === 'assign' && duty.rows && (
        <AssignDrawer
          context={context}
          departments={duty.rows}
          opening={drawer.opening}
          onClose={() => setDrawer(null)}
          onSaved={() => {
            setDrawer(null);
            duty.reload();
          }}
        />
      )}
    </Panel>
  );
}
