/**
 * @file Decimal strings for money and quantities. Values are never converted to floats.
 */

import { DEFAULT_CURRENCY, formatCurrency } from '@repo/shared';

const DECIMAL = /^\d{1,15}(\.\d{1,4})?$/;

/** @description A decimal above zero (or zero when allowed) with at most four places. */
export function isAmount(value: string, { allowZero = false } = {}): boolean {
  return DECIMAL.test(value) && (allowZero || /[1-9]/.test(value));
}

/** @description A quantity above zero; `EACH` items must be whole numbers. */
export function isQuantity(value: string, uom: string, options = {}): boolean {
  return isAmount(value, options) && (uom !== 'EACH' || /^\d+(\.0{1,4})?$/.test(value));
}

/** @description Trims insignificant zeros: `50.0000` → `50`, `2.5000` → `2.5`. */
export function formatQuantity(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

/** @description `₦42,525.00`, `$10.00`: the symbol comes from `@repo/shared`, the currency from the record. */
export function formatMoney(value: string, currency: string = DEFAULT_CURRENCY): string {
  return formatCurrency(value, currency);
}

/** @description Scaled integer form, for exact comparison and addition. */
export function scaled(value: string): bigint {
  const [whole = '0', fraction = ''] = value.replace('-', '').split('.');
  const result = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
  return value.startsWith('-') ? -result : result;
}

export function unscaled(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${absolute / 10_000n}.${(absolute % 10_000n).toString().padStart(4, '0')}`;
}

/** @description Sums decimal amounts per currency exactly, returning formatted totals. */
export function totalsByCurrency(rows: { amount: string; currency: string }[]): string[] {
  const totals = new Map<string, bigint>();
  for (const row of rows)
    totals.set(row.currency, (totals.get(row.currency) ?? 0n) + scaled(row.amount));
  return [...totals].map(([currency, value]) => formatMoney(unscaled(value), currency));
}
