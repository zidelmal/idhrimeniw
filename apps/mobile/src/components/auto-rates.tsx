import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { isStale } from '@/engine/rate-feed';
import { refreshRates } from '@/lib/refresh-rates';
import { useApp } from '@/providers/app-provider';

/**
 * Opt-in background refresh of exchange rates: when the app opens or comes back to the foreground and the
 * last update is older than 12 hours. Silent on failure (offline is normal for this app). Renders nothing.
 */
export function AutoRates() {
  const db = useSQLiteContext();
  const { settings } = useApp();
  const running = useRef(false);
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });

  useEffect(() => {
    const run = async () => {
      const s = latest.current;
      if (running.current || !s.onboarded || !s.autoRates || !isStale(s.ratesFetchedAt, new Date())) return;
      running.current = true;
      try {
        await refreshRates(db, s.mainCurrency);
      } catch {
        /* best effort */
      } finally {
        running.current = false;
      }
    };
    void run();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && void run());
    return () => sub.remove();
  }, [db, settings.autoRates, settings.onboarded]);

  return null;
}
