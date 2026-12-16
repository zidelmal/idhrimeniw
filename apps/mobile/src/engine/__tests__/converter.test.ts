import { describe, expect, it } from 'vitest';

import { convertTyped, crossRate, ratesDiffer } from '../converter';

const feed = { base: 'EUR', date: '2026-12-15', rates: { DZD: 150, QAR: 4, USD: 1.25, JPY: 160 } };

describe('crossRate', () => {
  it('uses the base directly in both directions', () => {
    expect(crossRate(feed, 'EUR', 'DZD')).toBe(150);
    expect(crossRate(feed, 'DZD', 'EUR')).toBeCloseTo(1 / 150, 12);
  });
  it('derives any other pair through the base', () => {
    expect(crossRate(feed, 'QAR', 'DZD')).toBe(37.5);
    expect(crossRate(feed, 'USD', 'JPY')).toBe(128);
  });
  it('is 1 for the same currency and null when a currency is unknown', () => {
    expect(crossRate(feed, 'QAR', 'QAR')).toBe(1);
    expect(crossRate(feed, 'QAR', 'XYZ')).toBeNull();
    expect(crossRate(feed, 'XYZ', 'EUR')).toBeNull();
  });
});

describe('convertTyped', () => {
  it('converts minor units respecting both currencies decimals', () => {
    expect(convertTyped(10000, 'EUR', 'JPY', 160)).toBe(16000); // 100.00 EUR -> 16000 JPY (0 decimals)
    expect(convertTyped(16000, 'JPY', 'EUR', 1 / 160)).toBe(10000);
  });
  it('treats an empty amount as one unit of the source currency', () => {
    expect(convertTyped(null, 'EUR', 'DZD', 150)).toBe(15000); // 1.00 EUR -> 150.00 DZD
    expect(convertTyped(null, 'JPY', 'EUR', 1 / 160)).toBe(1); // 1 JPY -> 0.01 EUR (rounded)
  });
});

describe('ratesDiffer', () => {
  it('ignores tiny differences and flags real ones', () => {
    expect(ratesDiffer(149.9, 150)).toBe(false);
    expect(ratesDiffer(150, 250)).toBe(true);
  });
});
