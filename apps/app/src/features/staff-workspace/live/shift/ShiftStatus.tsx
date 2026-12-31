/** @file Where the department's shift stands, at the top of an overview, with what to do next. */
import React from 'react';
import { Button, ButtonLink, Notice, ShiftLine } from '@repo/ui/kit';
import { parseMembership, useShift, whenExactly } from '../common';
import { can, useResource, type LiveContext } from '../kit-hooks';
import { assignedText, useMySlot } from '../slots';
import { handoverPhase, handoverRole } from '../reception/model';

export function ShiftStatus({
  context,
  why,
}: {
  context: LiveContext;
  /** Why starting a shift matters here, for example what gets counted. */
  why: string;
}): React.ReactElement | null {
  const { session } = context;
  const { allowed, shift, settled, error, reload } = useShift(context);
  const membership = useResource(context, '/api/v1/me', parseMembership, Boolean(shift));
  const slot = useMySlot(context, settled && !shift);
  const link = (label: string) => (
    <ButtonLink to={`/workspace/${session.departmentId}/shift`}>{label}</ButtonLink>
  );
  if (error)
    return (
      <Notice
        tone="problem"
        title="Couldn’t load the shift"
        action={<Button onClick={reload}>Try again</Button>}
      >
        {error}
      </Notice>
    );
  if (!allowed || !settled || (shift && !membership.settled)) return null;
  if (!shift)
    return (
      <Notice
        tone="waiting"
        title="No shift is open"
        action={can(session, 'shifts:open') && link('Start shift')}
      >
        {slot ? `${assignedText(slot)} ${why}` : why}
      </Notice>
    );
  const phase = handoverPhase(shift);
  const mine = handoverRole(shift, session.displayName, membership.data) === 'outgoing';
  if (phase === 'awaiting-incoming')
    return mine || !can(session, 'shifts:seal') ? (
      <Notice
        tone="waiting"
        title="Waiting for the next lead to count and accept"
        action={link('See the count')}
      >
        The shift stays open until they do.
      </Notice>
    ) : (
      <Notice
        tone="waiting"
        title={`${shift.openedByName} is handing over`}
        action={link('Count and accept')}
      >
        Count everything yourself, then accept.
      </Notice>
    );
  if (phase === 'needs-review')
    return (
      <Notice
        tone="problem"
        title="The handover needs counting again"
        action={can(session, 'shifts:open') && link('Count again')}
      >
        The next lead counted something different.
      </Notice>
    );
  return (
    <ShiftLine action={can(session, 'shifts:open') && link('Hand over')}>
      {mine ? 'On shift' : `${shift.openedByName} is on shift`} since {whenExactly(shift.openedAt)}
    </ShiftLine>
  );
}
