/** @file What Production did on the open shift, beside the count. */
import React from 'react';
import type { ShiftDto } from '@repo/shared';
import { Button, Facts, Notice, Panel } from '@repo/ui/kit';
import { parseProductionSummary } from '../../../api/operations';
import { useResource, type LiveContext } from '../kit-hooks';
import { linesText } from './model';

export function ShiftSummary({
  context,
  shift,
}: {
  context: LiveContext;
  shift: ShiftDto;
}): React.ReactElement {
  const { data, error, reload } = useResource(
    context,
    `/api/v1/production/summary?from=${encodeURIComponent(shift.openedAt)}&departmentId=${shift.departmentId}`,
    parseProductionSummary
  );
  return (
    <Panel title="This shift" padded>
      {error ? (
        <Notice
          tone="problem"
          title="Couldn’t load what was made"
          action={<Button onClick={reload}>Try again</Button>}
        >
          {error}
        </Notice>
      ) : !data ? (
        <p role="status">Adding up the shift…</p>
      ) : (
        <Facts
          items={[
            { label: 'Batches recorded', value: data.batches },
            { label: 'Sent to Dispatch', value: data.sent },
            { label: 'Waste', value: data.waste.length ? linesText(data.waste) : 'None' },
          ]}
        />
      )}
    </Panel>
  );
}
