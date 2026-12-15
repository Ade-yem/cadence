/**
 * @file Decimal money and quantity arithmetic on scaled integers (4 decimal places), never floats.
 */
import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';

const SCALE = 10_000n;
const DECIMAL = /^(-)?(\d{1,15})(?:\.(\d{1,4}))?$/;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

/** @description Parses a decimal string from the database or an already validated input. */
export function toScaled(value: string): bigint {
  const match = DECIMAL.exec(value);
  if (!match)
    throw invalid(`"${value}" is not a decimal with at most 4 decimal places.`);
  const scaled =
    BigInt(match[2]!) * SCALE + BigInt((match[3] ?? '').padEnd(4, '0'));
  return match[1] ? -scaled : scaled;
}

export function fromScaled(value: bigint): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / SCALE}.${(absolute % SCALE).toString().padStart(4, '0')}`;
}

/** @description Product of two scaled values, rounded half away from zero. */
export function multiply(a: bigint, b: bigint): bigint {
  const product = a * b;
  const absolute = product < 0n ? -product : product;
  const rounded = (absolute + SCALE / 2n) / SCALE;
  return product < 0n ? -rounded : rounded;
}

export interface ParseOptions {
  allowZero?: boolean;
  /** Permits negative values (adjustments). */
  signed?: boolean;
}

function parse(
  value: unknown,
  what: string,
  { allowZero, signed }: ParseOptions,
): bigint {
  if (typeof value !== 'string')
    throw invalid(`${what} must be a decimal string.`);
  const scaled = toScaled(value);
  if (!signed && scaled < 0n) throw invalid(`${what} cannot be negative.`);
  if (!allowZero && scaled === 0n) throw invalid(`${what} must not be zero.`);
  return scaled;
}

/** @description Validates a quantity; indivisible units (`EACH`) must be whole numbers. */
export function parseQuantity(
  value: string,
  uom: string,
  options: ParseOptions = {},
): bigint {
  const scaled = parse(value, 'Quantity', options);
  if (uom === 'EACH' && scaled % SCALE !== 0n)
    throw invalid('Quantity must be a whole number for this item.');
  return scaled;
}

export function parseAmount(value: string, options: ParseOptions = {}): bigint {
  return parse(value, 'Amount', options);
}
