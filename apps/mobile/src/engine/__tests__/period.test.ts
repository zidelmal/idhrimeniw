import { describe, expect, it } from 'vitest';

import { buckets, canGoNext, changeGranularity, periodLabel, rangeOf, shiftPeriod } from '../period';

describe('rangeOf', () => {
  it('covers a day, a Monday-to-Sunday week, a month and a year', () => {
    expect(rangeOf({ g: 'day', anchor: '2026-12-16' })).toEqual({ from: '2026-12-16', to: '2026-12-16' });
    expect(rangeOf({ g: 'week', anchor: '2026-12-16' })).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(rangeOf({ g: 'week', anchor: '2026-12-20' })).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(rangeOf({ g: 'month', anchor: '2026-02-10' })).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(rangeOf({ g: 'year', anchor: '2026-12-16' })).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

describe('shiftPeriod', () => {
  it('moves by one period, across month and year ends', () => {
    expect(shiftPeriod({ g: 'month', anchor: '2026-01-31' }, -1).anchor).toBe('2025-12-01');
    expect(shiftPeriod({ g: 'month', anchor: '2026-12-01' }, 1).anchor).toBe('2027-01-01');
    expect(shiftPeriod({ g: 'week', anchor: '2026-12-30' }, 1).anchor).toBe('2027-01-06');
    expect(shiftPeriod({ g: 'day', anchor: '2026-03-01' }, -1).anchor).toBe('2026-02-28');
    expect(shiftPeriod({ g: 'year', anchor: '2026-06-15' }, -1).anchor).toBe('2025-01-01');
  });
  it('does not go past today', () => {
    expect(canGoNext({ g: 'month', anchor: '2026-12-01' }, '2026-12-16')).toBe(false);
    expect(canGoNext({ g: 'month', anchor: '2026-11-01' }, '2026-12-16')).toBe(true);
    expect(canGoNext({ g: 'all', anchor: '2026-11-01' }, '2026-12-16')).toBe(false);
    expect(changeGranularity({ g: 'month', anchor: '2027-01-01' }, 'week', '2026-12-16').anchor).toBe('2026-12-16');
  });
});

describe('labels and buckets', () => {
  it('labels periods', () => {
    expect(periodLabel({ g: 'month', anchor: '2026-12-01' }, 'en-US')).toBe('December 2026');
    expect(periodLabel({ g: 'year', anchor: '2026-12-01' }, 'en-US')).toBe('2026');
    expect(periodLabel({ g: 'week', anchor: '2026-12-16' }, 'en-US')).toBe('14 – Dec 20, 2026');
  });
  it('splits a period into the right number of slices', () => {
    const t = '2026-12-16';
    expect(buckets({ g: 'day', anchor: t }, t, t, 'en-US')).toHaveLength(1);
    expect(buckets({ g: 'week', anchor: t }, t, t, 'en-US')).toHaveLength(7);
    expect(buckets({ g: 'month', anchor: t }, t, t, 'en-US')).toHaveLength(31);
    expect(buckets({ g: 'year', anchor: t }, t, t, 'en-US')).toHaveLength(12);
    expect(buckets({ g: 'all', anchor: t }, '2024-07-13', t, 'en-US')).toHaveLength(30);
    const years = buckets({ g: 'all', anchor: t }, '2019-01-05', t, 'en-US');
    expect(years.map((b) => b.label)).toEqual(['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
  });
});
