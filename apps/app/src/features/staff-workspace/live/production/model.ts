/**
 * @file Pure Production rules: what a batch form still needs, what should be left in the store, and
 * how a recorded batch reads. Exact decimals through scaled integers, never floats. The server
 * checks all of it again.
 */
import {
  WASTE_REASONS,
  type ProductionBatchDto,
  type ProductionOptionsDto,
  type WasteReason,
} from '@repo/shared';
import type { Tone } from '@repo/ui/kit';
import { isQuantity, scaled, unscaled } from '../../../api/decimal';
import { measure } from '../common';

export type Item = ProductionOptionsDto['products'][number];

export interface UsedRow {
  itemId: string;
  quantity: string;
  countedLeft: string;
}
export interface MadeRow {
  itemId: string;
  quantity: string;
  expectedQuantity: string;
}
export interface WasteRow {
  itemId: string;
  quantity: string;
  reason: WasteReason | '';
}
export interface BatchDraft {
  sourceDepartmentId: string;
  materials: UsedRow[];
  outputs: MadeRow[];
  waste: WasteRow[];
  differenceReason: string;
  notes: string;
}

export const newUsed = (): UsedRow => ({ itemId: '', quantity: '', countedLeft: '' });
export const newMade = (): MadeRow => ({ itemId: '', quantity: '', expectedQuantity: '' });
export const newWaste = (): WasteRow => ({ itemId: '', quantity: '', reason: '' });
export const emptyDraft = (): BatchDraft => ({
  sourceDepartmentId: '',
  materials: [newUsed()],
  outputs: [newMade()],
  waste: [],
  differenceReason: '',
  notes: '',
});

const strings = (row: unknown, keys: string[]) =>
  !!row && keys.every((k) => typeof (row as Record<string, unknown>)[k] === 'string');
/** @description True for a draft this version of the form wrote; anything else is dropped. */
export const isDraft = (value: unknown): value is BatchDraft => {
  const d = value as BatchDraft;
  const all = (rows: unknown, keys: string[]) =>
    Array.isArray(rows) && rows.every((row) => strings(row, keys));
  return (
    strings(d, ['sourceDepartmentId', 'differenceReason', 'notes']) &&
    all(d.materials, ['itemId', 'quantity', 'countedLeft']) &&
    all(d.outputs, ['itemId', 'quantity', 'expectedQuantity']) &&
    all(d.waste, ['itemId', 'quantity', 'reason'])
  );
};

const REASON_NAMES: Record<WasteReason, string> = {
  BURNT: 'Burnt',
  DROPPED: 'Dropped',
  SPOILED: 'Spoiled',
  QUALITY_REJECT: 'Not good enough',
  OTHER: 'Other',
};
export const wasteReason = (reason: WasteReason): string => REASON_NAMES[reason];
export const WASTE_OPTIONS = WASTE_REASONS.map((value) => ({ value, label: REASON_NAMES[value] }));

export interface UsedLine {
  item: Item | undefined;
  /** `null` until a valid quantity is entered, and when the store does not have enough. */
  left: string | null;
  /** Counted less than (−) or more than (+) what should be left. */
  gap: string | null;
  /** Shown while typing: nothing else on the form can fix it. */
  shortage: string | null;
  errors: { item: string | null; quantity: string | null; countedLeft: string | null };
}
export interface CheckedDraft {
  materials: UsedLine[];
  outputs: {
    item: Item | undefined;
    /** Made less than (−) or more than (+) expected. */
    gap: string | null;
    errors: { item: string | null; quantity: string | null; expectedQuantity: string | null };
  }[];
  waste: {
    item: Item | undefined;
    shortage: string | null;
    errors: { item: string | null; quantity: string | null; reason: string | null };
  }[];
  ok: boolean;
}

const quantityError = (uom: string, zero = false) =>
  uom === 'EACH'
    ? `Enter a whole number${zero ? ', or 0' : ''}`
    : zero
      ? 'Enter how much, or 0'
      : 'Enter an amount above zero';

/** @description Works out every line of the form: what is wrong, what is left and what is missing. */
export function checkDraft(
  draft: BatchDraft,
  options: ProductionOptionsDto,
  sourceDepartmentId: string
): CheckedDraft {
  const valid = (row: { quantity: string }, item: Item | undefined) =>
    !!item && isQuantity(row.quantity.trim(), item.uom);
  const material = (id: string) => options.materials.find((i) => i.id === id);
  const product = (id: string) => options.products.find((i) => i.id === id);
  const inStore = (id: string) =>
    scaled(
      options.stock.find((s) => s.departmentId === sourceDepartmentId && s.itemId === id)
        ?.quantity ?? '0'
    );
  // Wasted materials leave the store as well as the ones used.
  const leaving = (id: string) =>
    [...draft.materials, ...draft.waste]
      .filter((row) => row.itemId === id && valid(row, material(id)))
      .reduce((sum, row) => sum + scaled(row.quantity.trim()), 0n);
  const shortage = (item: Item | undefined) =>
    item && leaving(item.id) > inStore(item.id)
      ? `Only ${measure(unscaled(inStore(item.id)), item.uom)} in store`
      : null;
  const chosen = (
    rows: { itemId: string }[],
    index: number,
    item: Item | undefined,
    what: string
  ) =>
    !item
      ? `Choose ${what}`
      : rows.findIndex((row) => row.itemId === item.id) < index
        ? 'Already on a line above'
        : null;

  const materials = draft.materials.map((row, index): UsedLine => {
    const item = material(row.itemId);
    const short = shortage(item);
    const left =
      item && valid(row, item) && !short ? unscaled(inStore(item.id) - leaving(item.id)) : null;
    const counted = row.countedLeft.trim();
    const countable = !!item && isQuantity(counted, item.uom, { allowZero: true });
    return {
      item,
      left,
      gap: left !== null && countable ? unscaled(scaled(counted) - scaled(left)) : null,
      shortage: short,
      errors: {
        item: chosen(draft.materials, index, item, 'a material'),
        quantity: short ?? (item && !valid(row, item) ? quantityError(item.uom) : null),
        countedLeft: item && !countable ? quantityError(item.uom, true) : null,
      },
    };
  });
  const outputs = draft.outputs.map((row, index) => {
    const item = product(row.itemId);
    const expected = row.expectedQuantity.trim();
    const expectable = !!item && isQuantity(expected, item.uom);
    return {
      item,
      gap:
        valid(row, item) && expectable
          ? unscaled(scaled(row.quantity.trim()) - scaled(expected))
          : null,
      errors: {
        item: chosen(draft.outputs, index, item, 'a product'),
        quantity: item && !valid(row, item) ? quantityError(item.uom) : null,
        expectedQuantity: item && expected && !expectable ? quantityError(item.uom) : null,
      },
    };
  });
  const waste = draft.waste.map((row) => {
    const raw = material(row.itemId);
    const item = raw ?? product(row.itemId);
    // A material that is also used shows its shortage on that line.
    const short = draft.materials.some((m) => m.itemId === row.itemId) ? null : shortage(raw);
    return {
      item,
      shortage: short,
      errors: {
        item: item ? null : 'Choose what was wasted',
        quantity: short ?? (item && !valid(row, item) ? quantityError(item.uom) : null),
        reason: row.reason ? null : 'Choose a reason',
      },
    };
  });
  return {
    materials,
    outputs,
    waste,
    ok: [...materials, ...outputs, ...waste].every((line) =>
      Object.values(line.errors).every((error) => !error)
    ),
  };
}

const isZero = (value: string) => scaled(value) === 0n;
const size = (value: string) => value.replace('-', '');

/** @description `2 fewer`, `0.5 kg less`, `3 more` or `As expected`. */
export const againstText = (gap: string, uom: string): string =>
  isZero(gap)
    ? 'As expected'
    : `${measure(size(gap), uom)} ${scaled(gap) > 0n ? 'more' : uom === 'EACH' ? 'fewer' : 'less'}`;
/** @description `4 kg short`, `1 kg over` or `None`. */
export const gapText = (gap: string, uom: string): string =>
  isZero(gap) ? 'None' : `${measure(size(gap), uom)} ${scaled(gap) > 0n ? 'over' : 'short'}`;
export const isShort = (gap: string | null): boolean => gap !== null && scaled(gap) < 0n;

type Line = { itemName: string; uom: string; quantity: string };
/** @description `148 Family Loaf, 80 Butter Rolls`. */
export const linesText = (lines: readonly Line[]): string =>
  lines.map((l) => `${measure(l.quantity, l.uom)} ${l.itemName}`).join(', ');

/** @description Made against expected for a whole batch; `null` when nothing was expected. */
export function batchAgainst(batch: ProductionBatchDto): { text: string; short: boolean } | null {
  const known = batch.outputs.filter((o) => o.yieldVariance !== null);
  if (!known.length) return null;
  const off = known.filter((o) => !isZero(o.yieldVariance!));
  return {
    text:
      off
        .map(
          (o) =>
            `${againstText(o.yieldVariance!, o.uom)}${batch.outputs.length > 1 ? ` ${o.itemName}` : ''}`
        )
        .join(', ') || 'As expected',
    short: off.some((o) => isShort(o.yieldVariance)),
  };
}

export const STAGE_OPTIONS = [
  { value: '', label: 'Any status' },
  { value: 'NOT_SENT', label: 'Not sent yet' },
  { value: 'WAITING', label: 'Waiting for Dispatch' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'ACCEPTED_WITH_DIFFERENCE', label: 'Accepted with a difference' },
  { value: 'REVERSED', label: 'Reversed' },
] as const;

/** @description Where a batch is, in words, with how far Dispatch's count was off. */
export function batchStage(batch: ProductionBatchDto): { text: string; tone: Tone } {
  if (batch.status === 'REVERSED') return { text: 'Reversed', tone: 'neutral' };
  switch (batch.transfer?.status) {
    case undefined:
      return { text: 'Not sent yet', tone: 'waiting' };
    case 'PENDING':
      return { text: 'Waiting for Dispatch', tone: 'waiting' };
    case 'ACCEPTED':
      return { text: 'Accepted', tone: 'done' };
    case 'CANCELLED':
      return { text: 'Cancelled', tone: 'neutral' };
    default: {
      const only = batch.outputs.length === 1 ? batch.outputs[0]! : null;
      const gap =
        only?.acceptedQuantity != null &&
        unscaled(scaled(only.acceptedQuantity) - scaled(only.quantity));
      return {
        text: gap ? `Accepted, ${gapText(gap, only!.uom)}` : 'Accepted with a difference',
        tone: 'problem',
      };
    }
  }
}
export const isUnsent = (batch: ProductionBatchDto): boolean =>
  batch.status === 'POSTED' && batch.transfer === null;
