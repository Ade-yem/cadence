/** @file How stock movements and Dispatch's counts read. Exact decimals, never floats. */
import type { AcceptedTransferRowDto, MovementType } from '@repo/shared';
import type { Tone } from '@repo/ui/kit';
import { scaled, unscaled } from '../../../api/decimal';
import { measure } from '../common';
import { gapText } from '../production/model';

const VERBS: Record<MovementType, string> = {
  PROCUREMENT_RECEIPT: 'Delivered,',
  PROCUREMENT_REVERSAL: 'Delivery reversed,',
  PRODUCTION_CONSUMPTION: 'Used in',
  PRODUCTION_WASTE: 'Wasted in',
  PRODUCTION_REVERSAL: 'Put back from',
  TRANSFER_ACCEPTED: 'Accepted',
  FULFILLMENT: 'Fulfilled',
  ADJUSTMENT: 'Adjusted',
};
/** @description `Fulfilled ORD-000143`, or just `Adjusted` when there is no number behind it. */
export const changeText = (type: MovementType, number: string | null): string =>
  number ? `${VERBS[type]} ${number}` : VERBS[type].replace(/,$| (in|from)$/, '');

/** @description `+78` or `−50 kg`, with a real minus sign. */
export const deltaText = (delta: string, uom: string): string =>
  `${delta.startsWith('-') ? '−' : '+'}${measure(delta.replace('-', ''), uom)}`;

/** @description How much is missing to fill a line, or `null` when there is enough. */
export const shortBy = (line: { quantity: string; onHand: string }): string | null => {
  const gap = scaled(line.quantity) - scaled(line.onHand);
  return gap > 0n ? unscaled(gap) : null;
};

/** @description What came of a count: `Accepted`, `Accepted, 2 short`, or that it differed. */
export function acceptedResult({ status, lines }: AcceptedTransferRowDto): {
  text: string;
  tone: Tone;
} {
  if (status === 'ACCEPTED') return { text: 'Accepted', tone: 'done' };
  const off = lines.filter((line) => scaled(line.discrepancyQuantity) !== 0n);
  return {
    text:
      off.length === 1
        ? `Accepted, ${gapText(off[0]!.discrepancyQuantity, off[0]!.uom)}`
        : 'Accepted with differences',
    tone: 'problem',
  };
}

/** @description `40 Sandwich Loaf and 20 Butter Rolls`. */
export const listText = (lines: readonly { name: string; uom: string; quantity: string }[]) =>
  new Intl.ListFormat('en-GB').format(
    lines.map((line) => `${measure(line.quantity, line.uom)} ${line.name}`)
  );
