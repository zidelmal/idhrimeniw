import type { SQLiteDatabase } from 'expo-sqlite';

import { listAccounts, listRates, saveApiRates, saveRateCache, setSetting } from '@/db/repo';
import { buildApiRates, planRefresh } from '@/engine/rate-feed';
import type { Feed } from '@/engine/rate-feed';
import { todayISO } from '@/lib/dates';
import { fetchFeed } from '@/lib/rate-fetch';

export type RefreshResult = {
  /** ok: fetched and stored · failed: no source reachable · nothing: no foreign-currency account to update. */
  status: 'ok' | 'failed' | 'nothing';
  updated: number;
  /** Currencies left untouched because the user's own rate is the latest. */
  keptManual: string[];
  /** Currencies the online service does not cover. */
  unavailable: string[];
};

/**
 * Refreshes rates between the main currency and every currency used by an account, in one request.
 * Safe to call offline: stored rates keep working and nothing is changed on failure.
 */
export async function refreshRates(
  db: SQLiteDatabase,
  main: string,
  fetchImpl: (base: string) => Promise<Feed | null> = fetchFeed,
  now: Date = new Date(),
): Promise<RefreshResult> {
  const accounts = await listAccounts(db, true);
  const plan = planRefresh(main, accounts.map((a) => a.currency), await listRates(db));
  if (plan.quotes.length === 0) return { status: 'nothing', updated: 0, keptManual: plan.keptManual, unavailable: [] };

  const feed = await fetchImpl(main);
  if (!feed) return { status: 'failed', updated: 0, keptManual: plan.keptManual, unavailable: [] };

  await saveRateCache(db, feed, now.toISOString());
  const { rows, unavailable } = buildApiRates(feed, plan.quotes, todayISO());
  await saveApiRates(db, rows);
  await setSetting(db, 'ratesFetchedAt', now.toISOString());
  return { status: 'ok', updated: rows.length, keptManual: plan.keptManual, unavailable };
}
