/** @file The two shifts of a day, when each runs, and which one a person is assigned to. */
import { SHIFT_SLOT_TIMES, type ShiftSlot } from '@repo/shared';
import { parseAssignments } from '../../api/operations';
import { dayKey, parseMembership, shiftDay } from './common';
import { can, useResource, type LiveContext } from './kit-hooks';

const SLOT_NAMES: Record<ShiftSlot, string> = { MORNING: 'Morning', EVENING: 'Evening' };
/** `17:00` as `5:00 pm`. */
const hour = (time: string): string => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const slotName = (slot: ShiftSlot): string => SLOT_NAMES[slot];
export const slotStart = (slot: ShiftSlot): string => hour(SHIFT_SLOT_TIMES[slot].from);
export const slotHours = (slot: ShiftSlot): string =>
  `${slotStart(slot)} to ${hour(SHIFT_SLOT_TIMES[slot].to)}`;

/** @description The next shift to start after now. */
export function nextSlot(now: Date): { date: string; slot: ShiftSlot } {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const today = dayKey(now);
  if (time < SHIFT_SLOT_TIMES.MORNING.from) return { date: today, slot: 'MORNING' };
  if (time < SHIFT_SLOT_TIMES.EVENING.from) return { date: today, slot: 'EVENING' };
  return { date: shiftDay(today, 1), slot: 'MORNING' };
}

/** @description The day and the rest of its working week, Monday to Saturday. */
export function restOfWeek(date: string): string[] {
  const days = [date];
  for (let next = shiftDay(date, 1); ; next = shiftDay(next, 1)) {
    const weekday = new Date(`${next}T00:00:00`).getDay();
    if (weekday === 1 || weekday === 0) break;
    days.push(next);
  }
  return days;
}

/** @description The slot running at a time of day. Before the morning starts, that is the morning. */
export const slotNow = (now: Date): ShiftSlot =>
  now.getHours() < Number(SHIFT_SLOT_TIMES.EVENING.from.slice(0, 2)) ? 'MORNING' : 'EVENING';

/** The shift the signed-in person leads here today: the one running now, else the one after it. */
export function useMySlot(context: LiveContext, enabled = true): ShiftSlot | null {
  const { session } = context;
  const on = enabled && can(session, 'shifts:read');
  const now = new Date();
  const today = dayKey(now);
  const { data: plan } = useResource(
    context,
    `/api/v1/shifts/assignments?from=${today}&to=${today}`,
    parseAssignments,
    on
  );
  const { data: me } = useResource(context, '/api/v1/me', parseMembership, on);
  const mine = (plan ?? [])
    .filter((a) => a.membershipId === me && a.departmentId === session.departmentId)
    .map((a) => a.slot);
  if (mine.includes(slotNow(now))) return slotNow(now);
  return slotNow(now) === 'MORNING' && mine.includes('EVENING') ? 'EVENING' : null;
}
/** `You are assigned to this morning, 7:00 am to 5:00 pm.` */
export const assignedText = (slot: ShiftSlot): string =>
  `You are assigned to this ${slotName(slot).toLowerCase()}, ${slotHours(slot)}.`;
