import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { loadRateCache, saveRateCache } from '@/db/repo';
import type { Feed } from '@/engine/rate-feed';
import { fetchFeed } from '@/lib/rate-fetch';

export type LiveRates = {
  feed: Feed | null;
  /** When the feed was downloaded (ISO). */
  fetchedAt: string | null;
  /** loading: a download is in progress · online: fresh feed · offline: showing the cached feed (or none). */
  status: 'loading' | 'online' | 'offline';
  refresh: () => Promise<void>;
};

/**
 * Rates for the converter: shows the cached feed instantly, then downloads a fresh one. Opening the converter
 * is the user's request for live rates, so this is not a background call. Works offline from the cache.
 */
export function useLiveRates(main: string): LiveRates {
  const db = useSQLiteContext();
  const [state, setState] = useState<{ feed: Feed | null; fetchedAt: string | null; status: LiveRates['status'] }>({
    feed: null,
    fetchedAt: null,
    status: 'loading',
  });

  const download = useCallback(async () => {
    const feed = await fetchFeed(main);
    if (!feed) return setState((s) => ({ ...s, status: 'offline' }));
    const fetchedAt = new Date().toISOString();
    await saveRateCache(db, feed, fetchedAt);
    setState({ feed, fetchedAt, status: 'online' });
  }, [db, main]);

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    await download();
  }, [download]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await loadRateCache(db);
      if (alive && cached) setState({ feed: cached.feed, fetchedAt: cached.fetchedAt, status: 'loading' });
      if (alive) await download();
    })();
    return () => {
      alive = false;
    };
  }, [db, download]);

  return { ...state, refresh };
}
