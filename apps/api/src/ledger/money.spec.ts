import { describe, expect, it } from 'vitest';
import {
  fromScaled,
  multiply,
  parseAmount,
  parseQuantity,
  toScaled,
} from './money.js';

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as { response?: { code?: string } }).response?.code;
  }
  return 'NO_ERROR';
};

describe('TEST-OPW-LED-007 decimal arithmetic', () => {
  it.each([
    ['0', 0n],
    ['1', 10_000n],
    ['12.3456', 123_456n],
    ['0.0001', 1n],
    ['-2.5', -25_000n],
    ['999999999999999.9999', 9_999_999_999_999_999_999n],
  ])('scales %s exactly', (value, expected) => {
    expect(toScaled(value)).toBe(expected);
  });

  it.each([
    [0n, '0.0000'],
    [1n, '0.0001'],
    [-25_000n, '-2.5000'],
    [-1n, '-0.0001'],
    [123_456n, '12.3456'],
  ])('formats %s', (value, expected) => {
    expect(fromScaled(value)).toBe(expected);
  });

  it('never drifts the way floating point does', () => {
    expect(fromScaled(toScaled('0.1') + toScaled('0.2'))).toBe('0.3000');
  });

  it('multiplies quantity by price with half-up rounding', () => {
    expect(fromScaled(multiply(toScaled('3'), toScaled('1200')))).toBe(
      '3600.0000',
    );
    expect(fromScaled(multiply(toScaled('0.5'), toScaled('0.0001')))).toBe(
      '0.0001',
    );
    expect(fromScaled(multiply(toScaled('0.4'), toScaled('0.0001')))).toBe(
      '0.0000',
    );
    expect(fromScaled(multiply(toScaled('-0.5'), toScaled('0.0001')))).toBe(
      '-0.0001',
    );
  });
});

describe('TEST-OPW-LED-007 quantity and amount validation', () => {
  it.each([
    ['1', 'EACH'],
    ['2.0000', 'EACH'],
    ['12.3456', 'KILOGRAM'],
    ['0.0001', 'LITRE'],
  ])('accepts %s %s', (value, uom) => {
    expect(parseQuantity(value, uom)).toBe(toScaled(value));
  });

  it.each([
    ['0', 'EACH'],
    ['0.0000', 'KILOGRAM'],
    ['-1', 'KILOGRAM'],
    ['2.5', 'EACH'],
    ['1.00001', 'KILOGRAM'],
    ['1e3', 'KILOGRAM'],
    ['', 'KILOGRAM'],
    [' 1', 'KILOGRAM'],
    ['1,5', 'KILOGRAM'],
    ['NaN', 'KILOGRAM'],
    ['Infinity', 'KILOGRAM'],
    ['1234567890123456', 'KILOGRAM'],
  ])('rejects quantity %j %s', (value, uom) => {
    expect(code(() => parseQuantity(value, uom))).toBe('VALIDATION_FAILED');
  });

  it('allows zero only when asked, and never a negative', () => {
    expect(parseQuantity('0', 'EACH', { allowZero: true })).toBe(0n);
    expect(
      code(() => parseQuantity('-0.0001', 'KILOGRAM', { allowZero: true })),
    ).toBe('VALIDATION_FAILED');
  });

  it('allows a signed non-zero value for adjustments', () => {
    expect(parseQuantity('-2', 'EACH', { signed: true })).toBe(-20_000n);
    expect(code(() => parseQuantity('0', 'EACH', { signed: true }))).toBe(
      'VALIDATION_FAILED',
    );
    expect(code(() => parseQuantity('-1.5', 'EACH', { signed: true }))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('rejects a number that is not a string', () => {
    expect(code(() => parseQuantity(1 as unknown as string, 'EACH'))).toBe(
      'VALIDATION_FAILED',
    );
    expect(code(() => parseAmount(undefined as unknown as string))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('parses positive amounts only', () => {
    expect(parseAmount('0.5')).toBe(5_000n);
    expect(code(() => parseAmount('0'))).toBe('VALIDATION_FAILED');
    expect(parseAmount('0', { allowZero: true })).toBe(0n);
    expect(code(() => parseAmount('-5'))).toBe('VALIDATION_FAILED');
    expect(code(() => parseAmount('1.00001'))).toBe('VALIDATION_FAILED');
  });
});
