/**
 * @file Finished stock on hand in Dispatch, the one figure Reception sells against.
 */
import { useMemo } from 'react';
import type { CatalogItem } from '@repo/ui/api/contracts';
import { parseAvailability } from '../../../api/operations';
import { formatMoney, formatQuantity, scaled, unscaled } from '../../../api/decimal';
import { can, useResource, type LiveContext } from '../kit-hooks';

const UNITS: Record<string, string> = {
  EACH: 'each',
  KILOGRAM: 'by the kilogram',
  GRAM: 'by the gram',
  LITRE: 'by the litre',
  MILLILITRE: 'by the millilitre',
  BAG: 'by the bag',
};
export const soldBy = (uom: string): string => UNITS[uom] ?? uom.toLowerCase().replaceAll('_', ' ');
export const formatPrice = (item: CatalogItem): string =>
  item.sellingPrice ? formatMoney(item.sellingPrice, item.currency ?? undefined) : 'No price yet';
export const formatLeft = (left: bigint): string => formatQuantity(unscaled(left));

const parse = (value: unknown) => {
  const totals = new Map<string, bigint>();
  for (const row of parseAvailability(value).items)
    totals.set(row.itemId, (totals.get(row.itemId) ?? 0n) + scaled(row.quantity));
  return { totals, at: new Date().toISOString() };
};

/** Finished stock on hand in Dispatch, summed by product. Fulfilment is what enforces it. */
export function useAvailability(context: LiveContext) {
  const allowed = can(context.session, 'inventory:availability:read');
  const { data, error, settled, reload } = useResource(
    context,
    '/api/v1/inventory/availability',
    parse,
    allowed
  );
  return useMemo(
    () => ({
      /** False when the figures may not be read or did not load; then nothing is limited. */
      known: data !== null,
      at: data?.at ?? null,
      left: (itemId: string): bigint => data?.totals.get(itemId) ?? 0n,
      settled: settled || !allowed,
      error,
      reload,
    }),
    [data, settled, allowed, error, reload]
  );
}
