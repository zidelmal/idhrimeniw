import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import { RateBook } from '@/engine/fx';
import type { StatTx } from '@/engine/stats';

import { useLoad } from './events';
import { listAccounts, listCategories, listFxRates, listRates, listTransactions, type TxFilter } from './repo';

export function useAccounts(includeArchived = false) {
  const db = useSQLiteContext();
  return useLoad(() => listAccounts(db, includeArchived), [db, includeArchived]);
}

export function useCategories(includeArchived = false) {
  const db = useSQLiteContext();
  return useLoad(() => listCategories(db, includeArchived), [db, includeArchived]);
}

export function useRateBook(): RateBook {
  const db = useSQLiteContext();
  const { data } = useLoad(() => listFxRates(db), [db]);
  return useMemo(() => new RateBook(data ?? []), [data]);
}

export function useRates() {
  const db = useSQLiteContext();
  return useLoad(() => listRates(db), [db]);
}

export function useTransactions(filter: TxFilter = {}) {
  const db = useSQLiteContext();
  const key = JSON.stringify(filter);
  return useLoad(() => listTransactions(db, filter), [db, key]);
}

/** All operations as lightweight stat records (personal-scale data: loaded in memory). */
export function useStatTxs() {
  const db = useSQLiteContext();
  const { data, loading } = useLoad(() => listTransactions(db), [db]);
  const statTxs = useMemo<StatTx[]>(
    () =>
      (data ?? []).map((t) => ({
        accountId: t.accountId,
        currency: t.currency,
        amount: t.amount,
        date: t.date,
        kind: t.kind,
        categoryId: t.categoryId,
      })),
    [data],
  );
  return { txs: data, statTxs, loading };
}
