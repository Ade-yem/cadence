/**
 * @file Dispatch intake: a blind count of what Production sent.
 */
import React, { useState } from 'react';
import type { TransferForDispatchDto } from '@repo/shared';
import { isQuantity } from '../../api/decimal';
import { parseAcceptedTransfer, parsePendingTransfer } from '../../api/operations';
import { PageTitle, Rx, SectionTitle, formatDate, formatTime } from './reception/parts';
import { Confirmation, Field, ListState, Problem } from './kit';
import { can, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

function TransferCard({
  context,
  transfer,
  onAccepted,
}: {
  context: LiveContext;
  transfer: TransferForDispatchDto;
  onAccepted: (message: string) => void;
}): React.ReactElement {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  /** The server has recorded a differing count: it can now only be explained. */
  const [locked, setLocked] = useState(false);
  const { submit, busy, error, errorCode, setError } = useSubmit(context);
  const online = useOnline();
  const mayAccept = can(context.session, 'transfer:accept');
  const awaitingReason = locked || errorCode === 'DISCREPANCY_REASON_REQUIRED';

  const accept = async (event: React.FormEvent) => {
    event.preventDefault();
    for (const line of transfer.lines)
      if (!isQuantity((counts[line.id] ?? '').trim(), line.uom, { allowZero: true }))
        return setError(`Count ${line.itemName}. Enter 0 if none arrived.`);
    if (awaitingReason && !reason.trim()) {
      setLocked(true);
      return setError('Add a reason for the difference.');
    }
    const result = await submit(
      `/api/v1/transfers/${transfer.id}/accept`,
      {
        lines: transfer.lines.map((l) => ({
          lineId: l.id,
          acceptedQuantity: counts[l.id]!.trim(),
        })),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      },
      parseAcceptedTransfer
    );
    if (result)
      onAccepted(
        result.status === 'ACCEPTED'
          ? `${result.number} accepted into stock.`
          : `${result.number} accepted with a difference. It has been recorded.`
      );
  };

  return (
    <form className="panel padded stack" onSubmit={accept} noValidate aria-label={transfer.number}>
      <SectionTitle title={transfer.number}>
        <span className="muted mono">
          {formatDate(transfer.createdAt)} · {formatTime(transfer.createdAt)}
        </span>
      </SectionTitle>
      <p className="muted">Count each item as it arrives. Enter 0 if none arrived.</p>
      <div className="row-fields">
        {transfer.lines.map((line) => (
          <Field key={line.id} label={`Counted ${line.itemName} (${line.uom})`}>
            {(id) => (
              <input
                id={id}
                inputMode={line.uom === 'EACH' ? 'numeric' : 'decimal'}
                readOnly={awaitingReason || !mayAccept}
                value={counts[line.id] ?? ''}
                onChange={(e) => setCounts((c) => ({ ...c, [line.id]: e.target.value }))}
              />
            )}
          </Field>
        ))}
      </div>
      {awaitingReason && (
        <Field label="Reason for the difference">
          {(id) => (
            <input
              id={id}
              autoFocus
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setLocked(true);
                setReason(e.target.value);
              }}
            />
          )}
        </Field>
      )}
      <Problem message={error} />
      {!online && <p className="muted">You're offline. Reconnect to accept this transfer.</p>}
      {mayAccept && (
        <button
          type="submit"
          className="button primary"
          disabled={busy || !online}
          aria-busy={busy}
        >
          {busy ? 'Saving…' : `Accept ${transfer.number}`}
        </button>
      )}
    </form>
  );
}

export function TransferIntake({ context }: { context: LiveContext }): React.ReactElement {
  const list = useList(context, '/api/v1/transfers/pending', parsePendingTransfer);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <Rx>
      <PageTitle title="Incoming from Production" />
      <Confirmation message={saved} />
      <ListState list={list} empty="Nothing is waiting to be counted.">
        <div className="stack-lg">
          {list.rows?.map((transfer) => (
            <TransferCard
              key={transfer.id}
              context={context}
              transfer={transfer}
              onAccepted={(message) => {
                setSaved(message);
                list.reload();
              }}
            />
          ))}
        </div>
      </ListState>
    </Rx>
  );
}
