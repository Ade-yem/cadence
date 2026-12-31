/** @file Incoming stock: count what Production sent, without its figure, and what came in today. */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { AcceptedTransferRowDto, TransferForDispatchDto } from '@repo/shared';
import {
  Button,
  DataTable,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  LineCell,
  Notice,
  PageHeader,
  Pager,
  Panel,
  PanelSplit,
  Status,
  TextField,
  type Column,
} from '@repo/ui/kit';
import { isQuantity } from '../../../api/decimal';
import {
  parseAcceptedRow,
  parseAcceptedTransfer,
  parsePendingTransfer,
} from '../../../api/operations';
import { clock, measure, startOfDay, unitOf, whenExactly } from '../common';
import { can, useOnline, usePagedList, useSubmit, type LiveContext } from '../kit-hooks';
import { acceptedResult, listText } from './model';

const WAITING_SIZE = 10;
const TODAY_SIZE = 25;

function CountCard({
  context,
  transfer,
  onAccepted,
}: {
  context: LiveContext;
  transfer: TransferForDispatchDto;
  onAccepted: () => void;
}) {
  // The server keeps a count that differed, so after a reload it can still only be explained.
  const recorded = transfer.lines.every((line) => line.lockedQuantity !== null);
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    recorded ? Object.fromEntries(transfer.lines.map((l) => [l.id, l.lockedQuantity!])) : {}
  );
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [explained, setExplained] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const [differed, setDiffered] = useState(recorded);
  if (errorCode === 'DISCREPANCY_REASON_REQUIRED' && !differed) setDiffered(true);
  const online = useOnline();
  const accepts = can(context.session, 'transfer:accept');
  const problem = ({ id, uom }: TransferForDispatchDto['lines'][number]) => {
    const value = (counts[id] ?? '').trim();
    if (isQuantity(value, uom, { allowZero: true })) return null;
    return value
      ? uom === 'EACH'
        ? 'Enter a whole number'
        : 'Enter what you counted'
      : 'Enter 0 if none came';
  };

  const accept = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (transfer.lines.some(problem)) return;
    if (differed) {
      setExplained(true);
      if (!reason.trim()) return;
    }
    const result = await submit(
      `/api/v1/transfers/${transfer.id}/accept`,
      {
        lines: transfer.lines.map((l) => ({
          lineId: l.id,
          acceptedQuantity: counts[l.id]!.trim(),
        })),
        ...(differed ? { reason: reason.trim() } : {}),
      },
      parseAcceptedTransfer
    );
    if (!result) return;
    toast.success(
      `${listText(
        transfer.lines.map((l) => ({
          name: l.itemName,
          uom: l.uom,
          quantity: counts[l.id]!.trim(),
        }))
      )} added to stock`
    );
    onAccepted();
  };

  return (
    <Panel title={transfer.number}>
      <form onSubmit={accept} noValidate aria-label={`Count ${transfer.number}`}>
        <PanelSplit
          side={
            <div className="cd-form">
              {differed ? (
                <>
                  <Notice tone="waiting" title="Your count is different from what Production sent">
                    Your count is locked. Say why it might differ and the manager will look into it.
                  </Notice>
                  {accepts && (
                    <TextField
                      label="Reason"
                      placeholder="For example: two were crushed"
                      maxLength={500}
                      value={reason}
                      onChange={setReason}
                      error={explained && !reason.trim() ? 'Say why it might differ' : null}
                    />
                  )}
                </>
              ) : (
                <Facts
                  items={[
                    { label: 'Batch', value: transfer.batchNumber },
                    { label: 'Sent by', value: transfer.sentByName },
                    { label: 'Sent at', value: whenExactly(transfer.createdAt) },
                  ]}
                />
              )}
              {error && errorCode !== 'DISCREPANCY_REASON_REQUIRED' && (
                <Notice tone="problem" title={error} />
              )}
              {accepts ? (
                <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                  {differed ? 'Accept with a difference' : 'Accept'}
                </Button>
              ) : (
                <p className="cd-hint">You can’t accept stock. Ask the shift lead.</p>
              )}
            </div>
          }
        >
          <FormLines
            layout="check"
            headings={[{ label: 'Product' }, { label: 'Your count', numeric: differed }]}
          >
            {transfer.lines.map((line) => (
              <FormLine key={line.id}>
                <strong>{line.itemName}</strong>
                {differed ? (
                  <LineCell heading="Your count" figure numeric strong>
                    {measure(counts[line.id] ?? '0', line.uom)}
                  </LineCell>
                ) : (
                  <TextField
                    label={`${line.itemName} counted`}
                    hideLabel
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Count"
                    unit={unitOf(line.uom)}
                    disabled={!accepts}
                    value={counts[line.id] ?? ''}
                    onChange={(value) => setCounts((now) => ({ ...now, [line.id]: value }))}
                    error={checked ? problem(line) : null}
                  />
                )}
              </FormLine>
            ))}
          </FormLines>
        </PanelSplit>
      </form>
    </Panel>
  );
}

const COLUMNS: readonly Column<AcceptedTransferRowDto>[] = [
  { key: 'transfer', header: 'Transfer', phone: 'title', cell: (row) => row.number },
  {
    key: 'counted',
    header: 'Counted',
    phone: 'detail',
    cell: (row) => (
      <>
        {listText(
          row.lines.map((l) => ({ name: l.itemName, uom: l.uom, quantity: l.acceptedQuantity }))
        )}
        {row.discrepancyReason && <small>{row.discrepancyReason}</small>}
      </>
    ),
  },
  {
    key: 'accepted',
    header: 'Accepted',
    cell: (row) => `${row.acceptedByName}, ${clock(row.acceptedAt)}`,
  },
  {
    key: 'result',
    header: 'Result',
    numeric: true,
    phone: 'status',
    cell: (row) => {
      const { text, tone } = acceptedResult(row);
      return <Status tone={tone}>{text}</Status>;
    },
  },
];

export function IncomingPage({ context }: { context: LiveContext }): React.ReactElement {
  const [page, setPage] = useState(1);
  const [todayPage, setTodayPage] = useState(1);
  const [today] = useState(startOfDay);
  const waiting = usePagedList(context, '/api/v1/transfers/pending', parsePendingTransfer, {
    page,
    pageSize: WAITING_SIZE,
  });
  const accepted = usePagedList(context, '/api/v1/transfers/accepted', parseAcceptedRow, {
    page: todayPage,
    pageSize: TODAY_SIZE,
    params: useMemo(() => ({ from: today }), [today]),
  });
  // The last one on a page was accepted: go back to the page before it.
  if (waiting.rows?.length === 0 && page > 1) setPage(page - 1);

  return (
    <>
      <PageHeader title="Incoming stock" description="Count what arrived before you accept it." />
      {waiting.rows?.length ? (
        waiting.rows.map((transfer) => (
          <CountCard
            key={transfer.id}
            context={context}
            transfer={transfer}
            onAccepted={() => {
              waiting.reload();
              accepted.reload();
            }}
          />
        ))
      ) : (
        <Panel title="To count">
          {waiting.error ? (
            <div role="alert">
              <EmptyMessage
                title="Couldn’t load incoming stock"
                action={<Button onClick={waiting.reload}>Try again</Button>}
              >
                {waiting.error}
              </EmptyMessage>
            </div>
          ) : waiting.rows ? (
            <EmptyMessage title="Nothing to count">
              Batches appear here as soon as Production sends them.
            </EmptyMessage>
          ) : (
            <p role="status" className="cd-pad">
              Loading incoming stock…
            </p>
          )}
        </Panel>
      )}
      {waiting.pageInfo && waiting.pageInfo.totalRecords > WAITING_SIZE && (
        <Pager
          page={page}
          pageSize={WAITING_SIZE}
          total={waiting.pageInfo.totalRecords}
          onPage={setPage}
        />
      )}
      <Panel title="Accepted today">
        <DataTable
          label="Accepted today"
          columns={COLUMNS}
          rows={accepted.rows}
          rowKey={(row) => row.id}
          error={accepted.error}
          onRetry={accepted.reload}
          empty={{ title: 'Nothing accepted yet today' }}
        />
        {accepted.pageInfo && accepted.pageInfo.totalRecords > TODAY_SIZE && (
          <Pager
            page={todayPage}
            pageSize={TODAY_SIZE}
            total={accepted.pageInfo.totalRecords}
            onPage={setTodayPage}
          />
        )}
      </Panel>
    </>
  );
}
