import type { PurchaseOrderStatus } from '@repo/shared';
import { toScaled } from '../ledger/money.js';

export interface LineProgress {
  orderedQuantity: string;
  receivedQuantity: string;
}

/**
 * Derives the operational status of a non-cancelled purchase order from its
 * ordered and received line quantities using exact scaled-integer arithmetic.
 */
export function computePurchaseOrderStatus(
  lines: readonly LineProgress[],
): Exclude<PurchaseOrderStatus, 'CANCELLED'> {
  let anyReceived = false;
  let allComplete = lines.length > 0;
  for (const line of lines) {
    const ordered = toScaled(line.orderedQuantity);
    const received = toScaled(line.receivedQuantity);
    if (received > 0n) anyReceived = true;
    if (received < ordered) allComplete = false;
  }
  if (allComplete) return 'RECEIVED';
  if (anyReceived) return 'PARTIALLY_RECEIVED';
  return 'OPEN';
}
