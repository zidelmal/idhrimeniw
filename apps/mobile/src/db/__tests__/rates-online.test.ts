import type { SQLiteDatabase } from 'expo-sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Feed } from '@/engine/rate-feed';
import { refreshRates } from '@/lib/refresh-rates';

import { createAccount, getSettings, listRates, loadRateCache, saveApiRates, saveRateCache, upsertRate } from '../repo';
import { migrate } from '../schema';
import { adapter } from './sqlite-adapter';

let n = 0;
vi.mock('expo-crypto', () => ({ randomUUID: () => `id-${++n}` }));
vi.mock('@/lib/dates', async (orig) => ({ ...(await orig<typeof import('@/lib/dates')>()), todayISO: () => '2026-12-16' }));

let db: SQLiteDatabase;
const acct = (name: string, currency: string) =>
  createAccount(db, { name, type: 'checking', currency, icon: '🏦', color: '#000', openingBalance: 0 });
const feed = (rates: Record<string, number>, date = '2026-12-15'): Feed => ({ base: 'EUR', date, rates });
const now = new Date('2026-12-16T10:00:00Z');

beforeEach(async () => {
  db = adapter();
  await migrate(db);
});

describe('saveApiRates', () => {
  it('inserts online rates and refreshes them, but never overwrites a manual or transfer rate', async () => {
    await upsertRate(db, { base: 'EUR', quote: 'DZD', rate: 250, asOf: '2026-12-15', source: 'manual' });
    await saveApiRates(db, [
      { base: 'EUR', quote: 'DZD', rate: 149, asOf: '2026-12-15' }, // same key as the manual one
      { base: 'EUR', quote: 'QAR', rate: 3.9, asOf: '2026-12-15' },
    ]);
    await saveApiRates(db, [{ base: 'EUR', quote: 'QAR', rate: 4.0, asOf: '2026-12-15' }]);
    const rates = await listRates(db);
    expect(rates.find((r) => r.quote === 'DZD')).toMatchObject({ rate: 250, source: 'manual' });
    expect(rates.find((r) => r.quote === 'QAR')).toMatchObject({ rate: 4, source: 'api' });
  });
  it('ignores rows with unknown currencies or invalid values instead of failing the batch', async () => {
    await saveApiRates(db, [
      { base: 'EUR', quote: 'XYZ', rate: 2, asOf: '2026-12-15' },
      { base: 'EUR', quote: 'USD', rate: -1, asOf: '2026-12-15' },
      { base: 'EUR', quote: 'USD', rate: 1.1, asOf: 'nope' },
      { base: 'EUR', quote: 'USD', rate: 1.07, asOf: '2026-12-15' },
    ]);
    expect((await listRates(db)).map((r) => `${r.quote}:${r.rate}`)).toEqual(['USD:1.07']);
  });
});

describe('refreshRates', () => {
  it('fetches once for all foreign-currency accounts and records the time', async () => {
    await acct('Main', 'EUR');
    await acct('Qatar', 'QAR');
    await acct('Algeria', 'DZD');
    const fetchImpl = vi.fn(async () => feed({ DZD: 149.9, QAR: 3.9, USD: 1.07 }));
    const r = await refreshRates(db, 'EUR', fetchImpl, now);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('EUR');
    expect(r).toEqual({ status: 'ok', updated: 2, keptManual: [], unavailable: [] });
    expect((await listRates(db)).map((x) => x.quote).sort()).toEqual(['DZD', 'QAR']); // USD is not used by any account
    expect((await getSettings(db)).ratesFetchedAt).toBe(now.toISOString());
  });

  it('keeps rates the user entered and says so', async () => {
    await acct('Algeria', 'DZD');
    await acct('Qatar', 'QAR');
    await upsertRate(db, { base: 'EUR', quote: 'DZD', rate: 250, asOf: '2026-12-10', source: 'manual' });
    const r = await refreshRates(db, 'EUR', async () => feed({ DZD: 149.9, QAR: 3.9 }), now);
    expect(r).toMatchObject({ status: 'ok', updated: 1, keptManual: ['DZD'] });
    const dzd = (await listRates(db)).filter((x) => x.quote === 'DZD');
    expect(dzd).toEqual([expect.objectContaining({ rate: 250, source: 'manual' })]);
  });

  it('reports currencies the service does not cover', async () => {
    await acct('Qatar', 'QAR');
    await acct('Kuwait', 'KWD');
    const r = await refreshRates(db, 'EUR', async () => feed({ QAR: 3.9 }), now);
    expect(r).toMatchObject({ status: 'ok', updated: 1, unavailable: ['KWD'] });
  });

  it('changes nothing when offline', async () => {
    await acct('Qatar', 'QAR');
    const r = await refreshRates(db, 'EUR', async () => null, now);
    expect(r.status).toBe('failed');
    expect(await listRates(db)).toEqual([]);
    expect((await getSettings(db)).ratesFetchedAt).toBeNull();
  });

  it('does not call the network when no account needs a conversion', async () => {
    await acct('Main', 'EUR');
    const fetchImpl = vi.fn(async () => feed({}));
    expect((await refreshRates(db, 'EUR', fetchImpl, now)).status).toBe('nothing');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('rate cache', () => {
  it('keeps the latest feed, round-trips it and trims old bases', async () => {
    const db = adapter();
    await migrate(db);
    expect(await loadRateCache(db)).toBeNull();
    for (const [i, base] of ['EUR', 'USD', 'GBP', 'CHF'].entries()) {
      await saveRateCache(db, { base, date: '2026-12-15', rates: { DZD: 150 + i } }, `2026-12-15T10:0${i}:00.000Z`);
    }
    const last = await loadRateCache(db);
    expect(last?.feed).toEqual({ base: 'CHF', date: '2026-12-15', rates: { DZD: 153 } });
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rate_cache');
    expect(n?.n).toBe(3);
  });
});
