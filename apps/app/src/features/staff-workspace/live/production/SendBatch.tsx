/** @file Batches that still have to go to Dispatch, and the step that sends one. */
import React, { useState } from 'react';
import { toast } from 'sonner';
import type { ProductionBatchDto } from '@repo/shared';
import {
  Button,
  EmptyMessage,
  Facts,
  Modal,
  ModalFooter,
  Notice,
  Panel,
  SelectField,
  WorkList,
} from '@repo/ui/kit';
import { Link } from 'react-router';
import { parseBatch, parseProductionOptions } from '../../../api/operations';
import { measure, whenExactly } from '../common';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { linesText } from './model';
import type { useUnsent } from './use-unsent';

/** Hidden while nothing is waiting, so it only takes room when there is something to do. */
export function ReadyToSend({
  context,
  list,
  onSend,
}: {
  context: LiveContext;
  list: ReturnType<typeof useUnsent>;
  onSend: (batch: ProductionBatchDto) => void;
}): React.ReactElement | null {
  if (list.error)
    return (
      <Panel title="Ready to send">
        <div role="alert">
          <EmptyMessage
            title="Couldn’t load what is ready to send"
            action={<Button onClick={list.reload}>Try again</Button>}
          >
            {list.error}
          </EmptyMessage>
        </div>
      </Panel>
    );
  if (!list.rows?.length) return null;
  const total = list.pageInfo?.totalRecords ?? list.rows.length;
  const canSend = can(context.session, 'transfer:create');
  return (
    <Panel
      title="Ready to send"
      aside={
        total > list.rows.length && (
          <Link to={`/workspace/${context.session.departmentId}/records?status=NOT_SENT`}>
            See all {total}
          </Link>
        )
      }
    >
      <WorkList
        items={list.rows.map((batch, index) => ({
          id: batch.id,
          title: linesText(batch.outputs),
          detail: `${batch.number}, recorded ${whenExactly(batch.createdAt)}`,
          action: canSend && (
            <Button
              tone={index === 0 ? 'primary' : 'default'}
              aria-label={`Send ${batch.number} to Dispatch`}
              onClick={() => onSend(batch)}
            >
              Send to Dispatch
            </Button>
          ),
        }))}
      />
    </Panel>
  );
}

export function SendBatchDialog({
  context,
  batch,
  onClose,
  onSent,
}: {
  context: LiveContext;
  batch: ProductionBatchDto;
  onClose: () => void;
  onSent: () => void;
}): React.ReactElement {
  const options = useResource(context, '/api/v1/production/options', parseProductionOptions);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const [destination, setDestination] = useState('');
  const [checked, setChecked] = useState(false);
  const places = options.data?.dispatch ?? [];
  const chosen = places.length === 1 ? places[0]!.id : destination;

  const send = async () => {
    setChecked(true);
    if (!chosen) return;
    const sent = await submit(
      `/api/v1/production/batches/${batch.id}/send`,
      { destinationDepartmentId: chosen },
      parseBatch
    );
    if (!sent) return;
    toast.success(`${batch.number} sent to Dispatch`);
    onSent();
  };

  return (
    <Modal
      open
      size="sm"
      title={`Send ${batch.number} to Dispatch?`}
      description="Dispatch will count it without seeing your figure."
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Not yet
          </Button>
          <Button
            tone="primary"
            busy={busy}
            busyLabel="Sending…"
            disabled={!online || !options.data || places.length === 0}
            onClick={() => void send()}
          >
            Send to Dispatch
          </Button>
        </ModalFooter>
      }
    >
      <div className="cd-form">
        <Facts
          items={batch.outputs.map((o) => ({
            label: o.itemName,
            value: measure(o.quantity, o.uom),
          }))}
        />
        {places.length > 1 && (
          <SelectField
            label="Send to"
            placeholder="Choose a dispatch department"
            options={places.map((place) => ({ value: place.id, label: place.name }))}
            value={destination}
            onChange={setDestination}
            error={checked && !chosen ? 'Choose where it goes' : null}
          />
        )}
        {options.data && places.length === 0 && (
          <Notice tone="problem" title="This branch has no dispatch department">
            Ask the owner to add one, then send the batch.
          </Notice>
        )}
        {options.error && (
          <Notice
            tone="problem"
            title="Couldn’t load where to send it"
            action={<Button onClick={options.reload}>Try again</Button>}
          >
            {options.error}
          </Notice>
        )}
        {error && <Notice tone="problem" title={error} />}
      </div>
    </Modal>
  );
}
