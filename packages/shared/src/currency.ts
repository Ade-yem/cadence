/**
 * @file Every supported currency and its symbol, plus the one function that renders a price.
 * Pass the currency of the record being shown. Never hard-code a symbol in a component.
 */

export interface CurrencyInfo {
  /** ISO 4217 code, as stored on tenants, items and orders. */
  code: string;
  symbol: string;
  name: string;
}

export const CURRENCIES = {
  NGN: { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
  GHS: { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi' },
  KES: { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling' },
} as const satisfies Record<string, CurrencyInfo>;

export type CurrencyCode = keyof typeof CURRENCIES;

/** Used whenever a record carries no currency. */
export const DEFAULT_CURRENCY: CurrencyCode = 'NGN';

/** The supported currencies in display order, for pickers. */
export const CURRENCY_LIST: readonly CurrencyInfo[] = Object.values(CURRENCIES);

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && Object.hasOwn(CURRENCIES, value);
}

/** @description The symbol for a currency code, or the code itself when it is not supported. */
export function getCurrencySymbol(currency: string = DEFAULT_CURRENCY): string {
  const code = currency.toUpperCase();
  return isCurrencyCode(code) ? CURRENCIES[code].symbol : code;
}

/** @description `₦`, `$`, … for a known code; an unknown code is followed by a space (`XOF 5.00`). */
function prefix(currency: string): string {
  const code = currency.toUpperCase();
  return isCurrencyCode(code) ? CURRENCIES[code].symbol : `${code} `;
}

/**
 * @description Renders an amount with its currency symbol: `₦42,525.00`, `$1,200.50`, `-₦5.00`.
 * Decimal strings are formatted without ever becoming floats. A third or fourth decimal shows only
 * when it is non-zero. Numbers are accepted for plain display values such as plan prices.
 * @param amount - A decimal string (`"42525.0000"`) or a number.
 * @param currency - ISO code of the record being shown. Defaults to NGN.
 */
export function formatCurrency(
  amount: string | number,
  currency: string = DEFAULT_CURRENCY
): string {
  const text = typeof amount === 'number' ? amount.toFixed(4) : amount.trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return `${prefix(currency)}${text}`;
  const [, sign = '', whole = '0', fraction = ''] = match;
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimals = fraction.replace(/0+$/, '').padEnd(2, '0');
  return `${sign}${prefix(currency)}${grouped}.${decimals}`;
}
