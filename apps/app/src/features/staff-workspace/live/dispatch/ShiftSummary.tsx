/** @file What Dispatch did on the open shift, beside the count. */
import React from 'react';
import type { ShiftDto } from '@repo/shared';
import { Button, Facts, Notice, Panel } from '@repo/ui/kit';
import { parseFulfilmentSummary } from '../../../api/operations';
import { useResource, type LiveContext } from '../kit-hooks';

export function DispatchShiftSummary({
  context,
  shift,
}: {
  context: LiveContext;
  shift: ShiftDto;
}): React.ReactElement {
  const { data, error, reload } = useResource(
    context,
    `/api/v1/fulfillment/summary?from=${encodeURIComponent(shift.openedAt)}&departmentId=${shift.departmentId}`,
    parseFulfilmentSummary
  );
  return (
    <Panel title="This shift" padded>
      {error ? (
        <Notice
          tone="problem"
          title="Couldn’t load what was done"
          action={<Button onClick={reload}>Try again</Button>}
        >
          {error}
        </Notice>
      ) : !data ? (
        <p role="status">Adding up the shift…</p>
      ) : (
        <Facts
          items={[
            { label: 'Batches accepted', value: data.batchesAccepted },
            { label: 'Orders fulfilled', value: data.ordersFulfilled },
            { label: 'Orders still waiting', value: data.ordersWaiting },
          ]}
        />
      )}
    </Panel>
  );
}
