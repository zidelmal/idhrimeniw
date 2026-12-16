import { describe, expect, it } from 'vitest';

import { buildApiRates, isStale, parseCurrencyApi, parseExchangeRateApi, planRefresh, type StoredRate } from '../rate-feed';

describe('provider parsing', () => {
  it('reads the currency-api format and normalises codes', () => {
    const feed = parseCurrencyApi({ date: '2026-12-14', eur: { dzd: 149.28, qar: 3.9, bad: -1, nan: 'x' } }, 'EUR');
    expect(feed).toEqual({ base: 'EUR', date: '2026-12-14', rates: { DZD: 149.28, QAR: 3.9 } });
  });
  it('rejects malformed currency-api payloads', () => {
    expect(parseCurrencyApi(null, 'EUR')).toBeNull();
    expect(parseCurrencyApi({ date: 'yesterday', eur: { usd: 1 } }, 'EUR')).toBeNull();
    expect(parseCurrencyApi({ date: '2026-12-14' }, 'EUR')).toBeNull();
    expect(parseCurrencyApi({ date: '2026-12-14', usd: { eur: 1 } }, 'EUR')).toBeNull(); // wrong base
  });
  it('reads the ExchangeRate-API format and derives the date', () => {
    const feed = parseExchangeRateApi({ result: 'success', base_code: 'EUR', time_last_update_unix: 1797379351, rates: { DZD: 149.9, USD: 1.07 } }, 'eur');
    expect(feed).toEqual({ base: 'EUR', date: '2026-12-16', rates: { DZD: 149.9, USD: 1.07 } });
    expect(parseExchangeRateApi({ result: 'error' }, 'EUR')).toBeNull();
    expect(parseExchangeRateApi({ result: 'success', base_code: 'USD', time_last_update_unix: 1, rates: { EUR: 1 } }, 'EUR')).toBeNull();
  });
});

describe('planRefresh', () => {
  const stored = (base: string, quote: string, asOf: string, source: StoredRate['source']): StoredRate => ({ base, quote, asOf, source });

  it('skips the main currency and de-duplicates', () => {
    expect(planRefresh('EUR', ['EUR', 'QAR', 'QAR', 'DZD'], [])).toEqual({ quotes: ['DZD', 'QAR'], keptManual: [] });
  });
  it('keeps pairs whose latest rate was entered by the user, in either direction', () => {
    const plan = planRefresh('EUR', ['DZD', 'QAR', 'USD'], [
      stored('EUR', 'DZD', '2026-12-01', 'manual'),
      stored('QAR', 'EUR', '2026-12-02', 'transfer'),
      stored('EUR', 'USD', '2026-12-03', 'api'),
    ]);
    expect(plan).toEqual({ quotes: ['USD'], keptManual: ['DZD', 'QAR'] });
  });
  it('refreshes a pair again once an online rate is newer than the manual one', () => {
    const plan = planRefresh('EUR', ['USD'], [stored('EUR', 'USD', '2026-01-01', 'manual'), stored('EUR', 'USD', '2026-06-01', 'api')]);
    expect(plan.quotes).toEqual(['USD']);
  });
  it('treats a manual rate as protecting the pair when dated the same day as an online one', () => {
    const plan = planRefresh('EUR', ['USD'], [stored('EUR', 'USD', '2026-06-01', 'api'), stored('EUR', 'USD', '2026-06-01', 'manual')]);
    expect(plan.keptManual).toEqual(['USD']);
  });
});

describe('buildApiRates', () => {
  const feed = { base: 'EUR', date: '2026-12-15', rates: { DZD: 149.123456789012, QAR: 3.9 } };
  it('builds online rows, reports unknown currencies and limits precision', () => {
    const { rows, unavailable } = buildApiRates(feed, ['DZD', 'QAR', 'XYZ'], '2026-12-16');
    expect(rows).toEqual([
      { base: 'EUR', quote: 'DZD', rate: 149.1234568, asOf: '2026-12-15', source: 'api' },
      { base: 'EUR', quote: 'QAR', rate: 3.9, asOf: '2026-12-15', source: 'api' },
    ]);
    expect(unavailable).toEqual(['XYZ']);
  });
  it('never dates a rate in the future', () => {
    expect(buildApiRates({ ...feed, date: '2026-12-17' }, ['QAR'], '2026-12-16').rows[0].asOf).toBe('2026-12-16');
  });
});

describe('isStale', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  it('is stale when never fetched, unparseable, or older than the limit', () => {
    expect(isStale(null, now)).toBe(true);
    expect(isStale('garbage', now)).toBe(true);
    expect(isStale('2026-12-16T00:00:00Z', now)).toBe(true); // exactly 12h
    expect(isStale('2026-12-16T00:00:01Z', now)).toBe(false);
  });
});
