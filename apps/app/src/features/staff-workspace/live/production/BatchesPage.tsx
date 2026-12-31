/**
 * @file Batch records: what is ready to send, every batch, and one batch in a panel. A manager sees
 * the same records and can reverse one Dispatch has not accepted.
 */
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductionBatchDto } from '@repo/shared';
import {
  Button,
  ButtonLink,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  ModalFooter,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  Section,
  SelectField,
  Shortfall,
  Status,
  type Column,
} from '@repo/ui/kit';
import { scaled, unscaled } from '../../../api/decimal';
import { parseBatch } from '../../../api/operations';
import { measure, when, whenExactly } from '../common';
import {
  can,
  useDebounced,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { ReasonDialog } from '../ReasonDialog';
import {
  STAGE_OPTIONS,
  againstText,
  batchAgainst,
  batchStage,
  gapText,
  isShort,
  isUnsent,
  linesText,
  wasteReason,
} from './model';
import { ReadyToSend, SendBatchDialog } from './SendBatch';
import { useUnsent } from './use-unsent';

const PAGE_SIZE = 25;

function Against({ batch }: { batch: ProductionBatchDto }) {
  const against = batchAgainst(batch);
  if (!against) return <>–</>;
  return against.short ? <Shortfall>{against.text}</Shortfall> : <>{against.text}</>;
}
function Stage({ batch }: { batch: ProductionBatchDto }) {
  const stage = batchStage(batch);
  return <Status tone={stage.tone}>{stage.text}</Status>;
}

const COLUMNS: readonly Column<ProductionBatchDto>[] = [
  { key: 'batch', header: 'Batch', phone: 'title', cell: (batch) => batch.number },
  { key: 'made', header: 'Made', phone: 'detail', cell: (batch) => linesText(batch.outputs) },
  {
    key: 'against',
    header: 'Against expected',
    numeric: true,
    cell: (batch) => <Against batch={batch} />,
  },
  {
    key: 'waste',
    header: 'Waste',
    cell: (batch) => (batch.waste.length ? linesText(batch.waste) : 'None'),
  },
  {
    key: 'dispatch',
    header: 'Dispatch',
    phone: 'status',
    cell: (batch) => <Stage batch={batch} />,
  },
  {
    key: 'recorded',
    header: 'Recorded',
    numeric: true,
    phone: 'value',
    cell: (batch) => when(batch.createdAt),
  },
];

function BatchDrawer({
  context,
  id,
  found,
  onClose,
  onSend,
  onReverse,
}: {
  context: LiveContext;
  id: string;
  /** The row already on screen, if there is one. */
  found: ProductionBatchDto | undefined;
  onClose: () => void;
  onSend?: (batch: ProductionBatchDto) => void;
  /** Managers only. */
  onReverse?: (batch: ProductionBatchDto) => void;
}) {
  const fetched = useResource(
    context,
    `/api/v1/production/batches/${encodeURIComponent(id)}`,
    parseBatch,
    !found
  );
  const batch = found ?? fetched.data;
  const many = (batch?.outputs.length ?? 0) > 1;
  return (
    <Modal
      open
      placement="side"
      title={batch?.number ?? 'Batch'}
      description={
        batch ? `Recorded by ${batch.createdByName}, ${whenExactly(batch.createdAt)}` : undefined
      }
      onClose={onClose}
      footer={
        batch &&
        (onReverse && isReversible(batch) ? (
          <ModalFooter>
            <Button onClick={() => onReverse(batch)}>Reverse batch</Button>
          </ModalFooter>
        ) : (
          onSend &&
          isUnsent(batch) &&
          can(context.session, 'transfer:create') && (
            <ModalFooter>
              <Button tone="primary" onClick={() => onSend(batch)}>
                Send to Dispatch
              </Button>
            </ModalFooter>
          )
        ))
      }
    >
      {!batch ? (
        fetched.error ? (
          <Notice
            tone="problem"
            title="Couldn’t load this batch"
            action={<Button onClick={fetched.reload}>Try again</Button>}
          >
            {fetched.error}
          </Notice>
        ) : (
          <p role="status">Loading the batch…</p>
        )
      ) : (
        <>
          <Facts
            items={[
              { label: 'Dispatch', value: <Stage batch={batch} /> },
              {
                label: 'Transfer',
                value: batch.transfer
                  ? `${batch.transfer.number}, sent ${whenExactly(batch.transfer.sentAt)} by ${batch.transfer.sentByName}`
                  : batch.status === 'REVERSED'
                    ? 'Never sent'
                    : 'Made when you send it',
              },
              ...(batch.reversalReason
                ? [{ label: 'Why it was reversed', value: batch.reversalReason }]
                : []),
            ]}
          />
          <Section title="Made">
            <Facts
              items={batch.outputs.flatMap((o) => {
                const of = (label: string) =>
                  many ? `${o.itemName} ${label.toLowerCase()}` : label;
                return [
                  { label: o.itemName, value: measure(o.quantity, o.uom) },
                  ...(o.expectedQuantity !== null && o.yieldVariance !== null
                    ? [
                        { label: of('Expected'), value: measure(o.expectedQuantity, o.uom) },
                        {
                          label: of('Difference'),
                          value: isShort(o.yieldVariance) ? (
                            <Shortfall>{againstText(o.yieldVariance, o.uom)}</Shortfall>
                          ) : (
                            againstText(o.yieldVariance, o.uom)
                          ),
                        },
                      ]
                    : []),
                  ...(o.acceptedQuantity !== null
                    ? [
                        {
                          label: of('Counted by Dispatch'),
                          value: measure(o.acceptedQuantity, o.uom),
                        },
                      ]
                    : []),
                ];
              })}
            />
          </Section>
          <Section title="Materials used">
            <Facts
              items={batch.materials.flatMap((m) => {
                const gap =
                  m.countedLeft !== null && m.expectedLeft !== null
                    ? unscaled(scaled(m.countedLeft) - scaled(m.expectedLeft))
                    : null;
                return [
                  { label: m.itemName, value: measure(m.quantity, m.uom) },
                  ...(gap !== null && gap !== '0.0000'
                    ? [
                        {
                          label: `${m.itemName} left`,
                          value: isShort(gap) ? (
                            <Shortfall>{gapText(gap, m.uom)}</Shortfall>
                          ) : (
                            gapText(gap, m.uom)
                          ),
                        },
                      ]
                    : []),
                ];
              })}
            />
            {batch.differenceReason && <p>“{batch.differenceReason}”</p>}
          </Section>
          <Section title="Waste">
            {batch.waste.length ? (
              <Facts
                items={batch.waste.map((w) => ({
                  label: w.itemName,
                  value: `${measure(w.quantity, w.uom)}, ${wasteReason(w.reason).toLowerCase()}`,
                }))}
              />
            ) : (
              <p>None</p>
            )}
          </Section>
          {batch.notes && (
            <Section title="Notes">
              <p>{batch.notes}</p>
            </Section>
          )}
        </>
      )}
    </Modal>
  );
}

/** Dispatch has not counted it, so nothing downstream depends on it. */
const isReversible = (batch: ProductionBatchDto) =>
  batch.status === 'POSTED' && (!batch.transfer || batch.transfer.status === 'PENDING');

function ReverseBatch({
  context,
  batch,
  onClose,
  onReversed,
}: {
  context: LiveContext;
  batch: ProductionBatchDto;
  onClose: () => void;
  onReversed: () => void;
}) {
  const { submit, busy, error } = useSubmit(context);
  return (
    <ReasonDialog
      title={`Reverse ${batch.number}?`}
      message={`The materials go back into the store${batch.transfer ? ' and Dispatch no longer sees the transfer' : ''}. The batch stays in the records, marked reversed.`}
      placeholder="For example: wrong product chosen"
      confirmLabel="Reverse batch"
      keepLabel="Keep batch"
      busy={busy}
      error={error}
      onClose={onClose}
      onConfirm={async (reason) => {
        const done = await submit(
          `/api/v1/production/batches/${batch.id}/reverse`,
          { reason },
          parseBatch
        );
        if (!done) return;
        toast.success(`${done.number} reversed`);
        onReversed();
      }}
    />
  );
}

export function BatchesPage({
  context,
  oversees = false,
}: {
  context: LiveContext;
  /** A manager looks over Production's work; they don't record or send it. */
  oversees?: boolean;
}): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const [params, setParams] = useAddress();
  const stage = STAGE_OPTIONS.find((o) => o.value === params.get('status'))?.value ?? '';
  const openId = params.get('batch');
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${stage}|${search}`);
  const [reversing, setReversing] = useState<ProductionBatchDto | null>(null);
  const [sending, setSending] = useState<ProductionBatchDto | null>(null);
  const unsent = useUnsent(context, !oversees);
  const list = usePagedList(context, '/api/v1/production/batches', parseBatch, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ stage: stage || undefined, search: search || undefined }),
      [stage, search]
    ),
  });
  const setParam = (name: string, value: string | null) => setParams({ [name]: value });
  const record = !oversees && can(context.session, 'production:create');

  return (
    <>
      <PageHeader
        title={oversees ? 'Batches' : 'Batch records'}
        description={
          oversees ? 'What Production made, what it used, and whether Dispatch agreed.' : undefined
        }
        actions={
          record && (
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
      {!oversees && <ReadyToSend context={context} list={unsent} onSend={setSending} />}
      <Panel title={oversees ? undefined : 'All batches'}>
        <FilterBar>
          <SearchField label="Batch number or product" value={query} onChange={setQuery} />
          <SelectField
            label="Status"
            hideLabel
            value={stage}
            onChange={(value) => setParam('status', value)}
            options={STAGE_OPTIONS}
          />
        </FilterBar>
        <DataTable
          label="Batches"
          columns={COLUMNS}
          rows={list.rows}
          rowKey={(batch) => batch.id}
          onOpen={(batch) => setParam('batch', batch.id)}
          error={list.error}
          onRetry={list.reload}
          empty={
            search || stage
              ? {
                  title: search ? `Nothing matches “${search}”` : 'No batches with this status',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setParam('status', null);
                      }}
                    >
                      Show all batches
                    </Button>
                  ),
                }
              : {
                  title: 'No batches yet',
                  text: oversees
                    ? 'Production records them as they come out of the oven.'
                    : 'Record a batch and it will be listed here.',
                }
          }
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
      {openId && !sending && !reversing && (
        <BatchDrawer
          key={openId}
          context={context}
          id={openId}
          found={list.rows?.find((batch) => batch.id === openId)}
          onClose={() => setParam('batch', null)}
          onSend={oversees ? undefined : setSending}
          onReverse={oversees && can(context.session, 'ledger:reverse') ? setReversing : undefined}
        />
      )}
      {reversing && (
        <ReverseBatch
          context={context}
          batch={reversing}
          onClose={() => setReversing(null)}
          onReversed={() => {
            setReversing(null);
            setParam('batch', null);
            list.reload();
          }}
        />
      )}
      {sending && (
        <SendBatchDialog
          context={context}
          batch={sending}
          onClose={() => setSending(null)}
          onSent={() => {
            setSending(null);
            setParam('batch', null);
            unsent.reload();
            list.reload();
          }}
        />
      )}
    </>
  );
}
