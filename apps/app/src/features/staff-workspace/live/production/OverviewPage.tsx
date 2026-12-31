/** @file Production overview: the shift, what is ready to send, what was made and what is left. */
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { ProductionBatchDto, ProductionOptionsDto } from '@repo/shared';
import { ButtonLink, Columns, DataTable, PageHeader, Panel, Shortfall, Status } from '@repo/ui/kit';
import { scaled, unscaled } from '../../../api/decimal';
import { parseProductionOptions, parseProductionSummary } from '../../../api/operations';
import { greeting, longDay, measure, startOfDay } from '../common';
import { can, useResource, type LiveContext } from '../kit-hooks';
import { ShiftStatus } from '../shift/ShiftStatus';
import { againstText, isShort, type Item } from './model';
import { ReadyToSend, SendBatchDialog } from './SendBatch';
import { useUnsent } from './use-unsent';

/** What the branch's stores hold of one material, together. */
const onHand = (options: ProductionOptionsDto, item: Item): string =>
  unscaled(
    options.stock
      .filter((row) => row.itemId === item.id)
      .reduce((sum, row) => sum + scaled(row.quantity), 0n)
  );

export function ProductionOverview({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const [now] = useState(() => new Date());
  const [today] = useState(startOfDay);
  const [sending, setSending] = useState<ProductionBatchDto | null>(null);
  const unsent = useUnsent(context);
  const reads = can(session, 'production:read');
  const records = can(session, 'production:create');
  const made = useResource(
    context,
    `/api/v1/production/summary?from=${encodeURIComponent(today)}&departmentId=${session.departmentId}`,
    parseProductionSummary,
    reads
  );
  const options = useResource(
    context,
    '/api/v1/production/options',
    parseProductionOptions,
    records
  );

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${session.displayName}`}
        description={longDay(now)}
        actions={
          records && (
            <ButtonLink
              to={`${base}/batches/new`}
              tone="primary"
              icon={<Plus size={18} aria-hidden="true" />}
            >
              Record batch
            </ButtonLink>
          )
        }
      />
      <ShiftStatus
        context={context}
        why="Start one so the materials are counted against your name."
      />
      <ReadyToSend context={context} list={unsent} onSend={setSending} />
      <Columns even>
        {reads && (
          <Panel title="Made today">
            <DataTable
              label="Made today"
              rows={made.data?.products ?? null}
              rowKey={(row) => row.itemId}
              error={made.error}
              onRetry={made.reload}
              empty={{
                title: 'No batches yet today',
                text: 'Record the first one when it comes out of the oven.',
              }}
              columns={[
                {
                  key: 'product',
                  header: 'Product',
                  phone: 'title',
                  cell: (row) => row.itemName,
                },
                {
                  key: 'expected',
                  header: 'Expected',
                  numeric: true,
                  phone: 'detail',
                  phoneLabel: 'Expected',
                  cell: (row) => (row.expected === null ? '–' : measure(row.expected, row.uom)),
                },
                {
                  key: 'made',
                  header: 'Made',
                  numeric: true,
                  phone: 'value',
                  cell: (row) => measure(row.made, row.uom),
                },
                {
                  key: 'difference',
                  header: 'Difference',
                  numeric: true,
                  phone: 'status',
                  cell: (row) =>
                    row.difference === null ? (
                      '–'
                    ) : isShort(row.difference) ? (
                      <Shortfall>{againstText(row.difference, row.uom)}</Shortfall>
                    ) : (
                      againstText(row.difference, row.uom)
                    ),
                },
              ]}
            />
          </Panel>
        )}
        {records && (
          <Panel title="Materials left">
            <DataTable
              label="Materials left"
              rows={options.data?.materials ?? null}
              rowKey={(item) => item.id}
              error={options.error}
              onRetry={options.reload}
              empty={{
                title: 'No materials set up',
                text: 'Ask your manager to add them to the catalogue.',
              }}
              columns={[
                { key: 'name', header: 'Material', phone: 'title', cell: (item) => item.name },
                {
                  key: 'status',
                  header: 'Status',
                  phone: 'status',
                  cell: (item) => {
                    const left = scaled(onHand(options.data!, item));
                    if (left <= 0n) return <Status tone="problem">Out</Status>;
                    return item.reorderLevel !== null && left <= scaled(item.reorderLevel) ? (
                      <Status tone="waiting">Low</Status>
                    ) : null;
                  },
                },
                {
                  key: 'left',
                  header: 'On hand',
                  numeric: true,
                  phone: 'value',
                  cell: (item) => measure(onHand(options.data!, item), item.uom),
                },
              ]}
            />
          </Panel>
        )}
      </Columns>
      {sending && (
        <SendBatchDialog
          context={context}
          batch={sending}
          onClose={() => setSending(null)}
          onSent={() => {
            setSending(null);
            unsent.reload();
          }}
        />
      )}
    </>
  );
}
