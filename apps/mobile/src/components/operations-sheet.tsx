import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, View } from 'react-native';

import { Sheet } from '@/components/pickers';
import { TotalsStrip } from '@/components/totals-strip';
import { maps, TxRow } from '@/components/tx-row';
import { Divider, EmptyState } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useRateBook, useTransactions } from '@/db/hooks';
import type { TxFilter } from '@/db/repo';
import type { Transaction } from '@/db/types';
import { summarize } from '@/engine/stats';
import { useApp } from '@/providers/app-provider';

/**
 * A window listing the operations behind a number on screen. Closing it leaves the page, its period and its filters as they were.
 * Opening an operation closes the window first, so the edit screen comes up on its own.
 */
export function OperationsSheet({ visible, onClose, title, filter }: { visible: boolean; onClose: () => void; title: string; filter: TxFilter }) {
  const { settings } = useApp();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);
  const book = useRateBook();
  const { data } = useTransactions(visible ? filter : { limit: 0 });
  const { accountMap, categoryMap } = maps(accounts, categories);
  const list = useMemo(() => (visible ? (data ?? []) : []), [visible, data]);

  const totals = useMemo(() => {
    const currencies = new Set(list.map((x) => x.currency));
    const cur = currencies.size === 1 ? [...currencies][0] : settings.mainCurrency;
    const stat = list.map((x) => ({ accountId: x.accountId, currency: x.currency, amount: x.amount, date: x.date, kind: x.kind, categoryId: x.categoryId }));
    return { cur, ...summarize(stat, { from: '0000-01-01', to: '9999-12-31' }, cur, book) };
  }, [list, settings.mainCurrency, book]);

  const openTx = (path: string) => {
    onClose();
    router.push(path as never);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: Spacing.three, paddingBottom: Spacing.two }}>
        <TotalsStrip expense={totals.expense} income={totals.income} net={totals.net} currency={totals.cur} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingHorizontal: Spacing.three, paddingBottom: Spacing.five }}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={<EmptyState title="—" />}
        renderItem={({ item }: { item: Transaction }) => (
          <TxRow tx={item} accounts={accountMap} categories={categoryMap} book={book} onOpen={(path) => openTx(path)} />
        )}
      />
    </Sheet>
  );
}
