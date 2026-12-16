import { decimalsOf } from './currencies';

/**
 * Money is always an integer count of minor units (cents). Never a float.
 * Safe range is ±2^53 minor units, far beyond any personal budget.
 */
export type Minor = number;

export function assertMinor(value: number): Minor {
  if (!Number.isSafeInteger(value)) throw new Error(`Invalid minor amount: ${value}`);
  return value;
}

/** Round half away from zero (the usual "commercial" rounding). */
export function roundHalfAwayFromZero(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

/**
 * Parse a user-typed decimal string ("1 234,56", "1234.5", "-12") into minor units.
 * Returns null when the text is not a valid amount for the currency.
 */
export function parseAmount(input: string, currency: string): Minor | null {
  const decimals = decimalsOf(currency);
  let s = input.replace(/[\s  ']/g, '').trim();
  if (!s) return null;
  let negative = false;
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  // The last "," or "." is the decimal separator, unless it can only be a thousands separator
  // (exactly 3 trailing digits, a currency with fewer decimals, and no other separator before it).
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  let intPart = s;
  let fracPart = '';
  if (lastSep >= 0) {
    const head = s.slice(0, lastSep);
    const tail = s.slice(lastSep + 1);
    const thousands = tail.length === 3 && decimals < 3 && !/[.,]/.test(head);
    if (thousands) {
      intPart = head + tail;
    } else {
      intPart = head.replace(/[.,]/g, '');
      fracPart = tail;
    }
  }
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart)) return null;
  if (!intPart && !fracPart) return null;
  if (fracPart.length > decimals) return null;
  const frac = fracPart.padEnd(decimals, '0');
  const minor = Number(`${intPart || '0'}${frac}`);
  if (!Number.isSafeInteger(minor)) return null;
  return negative ? -minor : minor;
}

/** Minor units → plain decimal string with a "." separator, e.g. 12345 EUR → "123.45". */
export function toDecimalString(minor: Minor, currency: string): string {
  const decimals = decimalsOf(currency);
  const negative = minor < 0;
  const abs = Math.abs(minor).toString().padStart(decimals + 1, '0');
  const int = abs.slice(0, abs.length - decimals);
  const frac = decimals ? `.${abs.slice(abs.length - decimals)}` : '';
  return `${negative ? '-' : ''}${int}${frac}`;
}

/** Minor units → major-unit number, for display and charts only (never stored). */
export function toMajor(minor: Minor, currency: string): number {
  return minor / 10 ** decimalsOf(currency);
}

/** Display formatting through Intl (locale-aware). */
export function formatMoney(minor: Minor, currency: string, locale: string): string {
  const decimals = decimalsOf(currency);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(toMajor(minor, currency));
  } catch {
    return `${toMajor(minor, currency).toFixed(decimals)} ${currency}`;
  }
}
