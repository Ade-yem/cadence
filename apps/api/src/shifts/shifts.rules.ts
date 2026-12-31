import type { ReconciliationLineDto } from '@repo/shared';
import { fromScaled, toScaled } from '../ledger/money.js';

export interface VarianceInput {
  kind: 'CASH' | 'ITEM';
  itemId: string | null;
  label: string;
  currency: string | null;
  opening: string;
  delta: string;
  closing: string;
}

/**
 * Computes expected = opening + delta and variance = closing - expected
 * using exact scaled-integer arithmetic.
 */
export function computeVarianceLines(inputs: readonly VarianceInput[]): {
  lines: ReconciliationLineDto[];
  hasVariance: boolean;
} {
  let hasVariance = false;
  const lines: ReconciliationLineDto[] = inputs.map((input) => {
    const expectedScaled = toScaled(input.opening) + toScaled(input.delta);
    const countedScaled = toScaled(input.closing);
    const varianceScaled = countedScaled - expectedScaled;
    if (varianceScaled !== 0n) hasVariance = true;
    return {
      kind: input.kind,
      itemId: input.itemId,
      label: input.label,
      currency: input.currency,
      expected: fromScaled(expectedScaled),
      counted: fromScaled(countedScaled),
      variance: fromScaled(varianceScaled),
    };
  });
  return { lines, hasVariance };
}
