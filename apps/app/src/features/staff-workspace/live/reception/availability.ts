/**
 * @file Finished stock on hand in Dispatch, the one figure Reception sells against.
 */
import { useEffect, useState } from 'react';
import { parseAvailability } from '../../../api/operations';
import { scaled } from '../../../api/decimal';
import { can, type LiveContext } from '../kit-hooks';

/** Finished stock on hand in Dispatch, summed by product. Advisory: fulfilment is what enforces it. */
export function useAvailability({ api, scope, session }: LiveContext): Map<string, bigint> | null {
  const [totals, setTotals] = useState<Map<string, bigint> | null>(null);
  const allowed = can(session, 'inventory:availability:read');
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api
      .request('/api/v1/inventory/availability', { scope })
      .then((value) => {
        const next = new Map<string, bigint>();
        for (const row of parseAvailability(value).items)
          next.set(row.itemId, (next.get(row.itemId) ?? 0n) + scaled(row.quantity));
        if (active) setTotals(next);
      })
      .catch(() => {
        /* The order can still be taken without the stock hint. */
      });
    return () => {
      active = false;
    };
  }, [api, scope, allowed]);
  return totals;
}
