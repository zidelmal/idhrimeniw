/** ISO 4217 currencies supported by IdhrimenIw. `decimals` = number of minor-unit digits. */
export type Currency = { code: string; decimals: number; symbol?: string };

const ZERO = ['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'];
const THREE = ['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND'];
const TWO = [
  'AED', 'AFN', 'ALL', 'AMD', 'ARS', 'AUD', 'AZN', 'BAM', 'BDT', 'BGN', 'BRL', 'BWP', 'BYN', 'CAD', 'CHF',
  'CNY', 'COP', 'CZK', 'DKK', 'DZD', 'EGP', 'ETB', 'EUR', 'GBP', 'GEL', 'GHS', 'HKD', 'HUF', 'IDR', 'ILS',
  'INR', 'IRR', 'KES', 'KZT', 'LBP', 'LKR', 'MAD', 'MDL', 'MXN', 'MYR', 'NGN', 'NOK', 'NPR', 'NZD', 'PEN',
  'PHP', 'PKR', 'PLN', 'QAR', 'RON', 'RSD', 'RUB', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'TZS', 'UAH',
  'USD', 'UYU', 'UZS', 'ZAR', 'ZMW',
];

export const CURRENCIES: readonly Currency[] = [
  ...TWO.map((code) => ({ code, decimals: 2 })),
  ...ZERO.map((code) => ({ code, decimals: 0 })),
  ...THREE.map((code) => ({ code, decimals: 3 })),
].sort((a, b) => a.code.localeCompare(b.code));

const BY_CODE = new Map(CURRENCIES.map((c) => [c.code, c]));

export function isCurrencyCode(code: string): boolean {
  return BY_CODE.has(code);
}

export function getCurrency(code: string): Currency {
  const c = BY_CODE.get(code);
  if (!c) throw new Error(`Unknown currency: ${code}`);
  return c;
}

export function decimalsOf(code: string): number {
  return getCurrency(code).decimals;
}
