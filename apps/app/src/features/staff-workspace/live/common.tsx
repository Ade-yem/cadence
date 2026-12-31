/**
 * @file What every department's pages share: dates, the greeting, units and the current shift.
 */
import { useCallback } from 'react';
import type { Option } from '@repo/ui/kit';
import { formatQuantity } from '../../api/decimal';
import { parseShift, parseShiftCash } from '../../api/operations';
import { can, useResource, type LiveContext } from './kit-hooks';

const LOCALE = 'en-NG';

/** `4:12 pm` */
export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString(LOCALE, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

/** `18 Dec`, with the year when it is not this one. */
export const day = (iso: string): string => {
  const date = new Date(iso);
  return date.toLocaleDateString(LOCALE, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
};

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** The time today, otherwise the day. */
export const when = (iso: string): string => (isToday(iso) ? clock(iso) : day(iso));
/** The time today, otherwise the day and time. */
export const whenExactly = (iso: string): string =>
  isToday(iso) ? clock(iso) : `${day(iso)}, ${clock(iso)}`;

export const startOfDay = (daysAgo = 0): string => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString();
};

const pad = (n: number) => String(n).padStart(2, '0');
/** A moment's local calendar day, `YYYY-MM-DD`. */
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const fromKey = (key: string): Date => new Date(`${key}T00:00:00`);
export const isDayKey = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(fromKey(value).getTime());
/** The day some days before or after another. */
export const shiftDay = (key: string, by: number): string => {
  const date = fromKey(key);
  date.setDate(date.getDate() + by);
  return dayKey(date);
};
/** A calendar day as the times the server filters by: `from` included, `to` not. */
export const dayRange = (key: string): { from: string; to: string } => ({
  from: fromKey(key).toISOString(),
  to: fromKey(shiftDay(key, 1)).toISOString(),
});
/** `18 Dec` for a date with no time, such as when a delivery is expected. */
export const dateOnly = (key: string): string => day(`${key}T00:00:00`);

export const DATE_OPTIONS: readonly Option[] = [
  { value: '', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
];
/** The `from` parameter for a date choice; the range includes today. */
export const fromDate = (choice: string): string | undefined =>
  choice === 'today'
    ? startOfDay()
    : /^\d+$/.test(choice)
      ? startOfDay(Number(choice) - 1)
      : undefined;

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** `Good morning`, `Good afternoon` or `Good evening`. */
export const greeting = (now: Date): string =>
  now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';
/** `Thursday 18 December` */
export const longDay = (now: Date): string =>
  now
    .toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })
    .replace(',', '');

const UNITS: Record<string, string> = {
  KILOGRAM: 'kg',
  GRAM: 'g',
  LITRE: 'L',
  MILLILITRE: 'ml',
  BAG: 'bags',
};
/** The short unit beside a quantity. Counted items have none. */
export const unitOf = (uom: string): string | undefined => UNITS[uom];
/** `344 kg`, or `148` for something counted one by one. */
export const measure = (quantity: string, uom: string): string => {
  const unit = unitOf(uom);
  const shown = formatQuantity(quantity);
  return unit ? `${shown} ${unit === 'bags' && shown === '1' ? 'bag' : unit}` : shown;
};

/** The signed-in person's membership id from `/me`, which the session itself does not carry. */
export const parseMembership = (value: unknown): string | null => {
  const id = (value as { activeContext?: { membershipId?: unknown } } | null)?.activeContext
    ?.membershipId;
  return typeof id === 'string' ? id : null;
};

const parseCurrentShift = (value: unknown) => (value ? parseShift(value) : null);

/** The department's live shift and, where there is a cash drawer, what the server says is in it. */
export function useShift(context: LiveContext, { drawer = false } = {}) {
  const { session } = context;
  const allowed = can(session, 'shifts:read');
  const shift = useResource(
    context,
    `/api/v1/shifts/current?departmentId=${session.departmentId}`,
    parseCurrentShift,
    allowed
  );
  const id = shift.data?.id;
  const cash = useResource(
    context,
    `/api/v1/shifts/${id}/cash`,
    parseShiftCash,
    drawer && Boolean(id) && can(session, 'expenses:create')
  );
  const { reload: reloadShift } = shift;
  const { reload: reloadCash } = cash;
  const reload = useCallback(() => {
    reloadShift();
    reloadCash();
  }, [reloadShift, reloadCash]);
  return {
    allowed,
    shift: shift.data,
    cash: cash.data,
    settled: shift.settled,
    error: shift.error ?? cash.error,
    reload,
  };
}
