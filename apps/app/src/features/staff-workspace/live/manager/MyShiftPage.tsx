/** @file The manager's own shift in the store: materials and cash on hand, counted together. */
import React from 'react';
import { DEFAULT_CURRENCY, type ShiftDto } from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { Button, Facts, Notice, Panel } from '@repo/ui/kit';
import { formatMoney } from '../../../api/decimal';
import { parsePurchasingSummary, parseShiftCash } from '../../../api/operations';
import { can, useResource, type LiveContext } from '../kit-hooks';
import { StockShiftPage, cashOnHand } from '../shift/StockShiftPage';
import { base } from './purchasing';

function ManagerShiftSummary({ context, shift }: { context: LiveContext; shift: ShiftDto }) {
  const buys = can(context.session, 'procurement:read');
  const pays = can(context.session, 'expenses:create');
  const goods = useResource(
    context,
    `/api/v1/procurement/purchase-orders/summary?from=${encodeURIComponent(shift.openedAt)}`,
    parsePurchasingSummary,
    buys
  );
  const cash = useResource(context, `/api/v1/shifts/${shift.id}/cash`, parseShiftCash, pays);
  const error = goods.error ?? cash.error;
  const money = (amount: string) => formatMoney(amount, cash.data?.currency);
  return (
    <Panel title="This shift" padded>
      {error ? (
        <Notice
          tone="problem"
          title="Couldn’t load what was done"
          action={
            <Button
              onClick={() => {
                goods.reload();
                cash.reload();
              }}
            >
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      ) : (buys && !goods.data) || (pays && !cash.data) ? (
        <p role="status">Adding up the shift…</p>
      ) : (
        <Facts
          items={[
            ...(goods.data
              ? [{ label: 'Deliveries received', value: goods.data.delivered.count }]
              : []),
            ...(cash.data
              ? [
                  { label: 'Cash paid out', value: money(cash.data.paidOut) },
                  { label: 'Cash received', value: money(cash.data.otherIncome) },
                ]
              : []),
          ]}
        />
      )}
    </Panel>
  );
}

export function MyShiftPage({
  context,
  items,
}: {
  context: LiveContext;
  items: readonly CatalogItem[];
}): React.ReactElement {
  const currency = items.find((item) => item.currency)?.currency ?? DEFAULT_CURRENCY;
  return (
    <StockShiftPage
      context={context}
      title="My shift"
      back={{ to: `${base(context)}/shifts`, label: 'Shifts' }}
      what="materials and cash"
      items={[...items, cashOnHand(currency)]}
      summary={(shift) => <ManagerShiftSummary context={context} shift={shift} />}
    />
  );
}
