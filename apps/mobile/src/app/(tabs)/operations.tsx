import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AddFab } from '@/components/add-fab';
import { PeriodBar } from '@/components/period-bar';
import { categoryLabel, FilterPopup } from '@/components/pickers';
import { TotalsStrip } from '@/components/totals-strip';
import { maps, TxRow } from '@/components/tx-row';
import { Chip, EmptyState, ScreenHeader, Segmented, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useRateBook, useStatTxs, useTransactions } from '@/db/hooks';
import { NO_CATEGORY, type TxFilter } from '@/db/repo';
import type { Transaction } from '@/db/types';
import { decimalsOf } from '@/engine/currencies';
import { currentPeriod, rangeOf, type Granularity, type Period } from '@/engine/period';
import { summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/lib/dates';
import { amountForms, matchesQuery } from '@/lib/search';
import { useApp } from '@/providers/app-provider';

type KindFilter = 'all' | 'expense' | 'income' | 'transfer';
const PAGE = 60;
const KINDS: KindFilter[] = ['all', 'expense', 'income', 'transfer'];
const GRANULARITIES: Granularity[] = ['day', 'week', 'month', 'year', 'all'];
const csv = (v?: string) => (v ? v.split(',').filter(Boolean) : []);
const WIDE = { from: '0000-01-01', to: '9999-12-31' };

export default function Operations() {
  const { t, money, settings } = useApp();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ accountId?: string; accountIds?: string; categoryIds?: string; kind?: string; currency?: string; g?: string; d?: string; n?: string }>();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);
  const book = useRateBook();
  const { statTxs } = useStatTxs();
  const today = todayISO();
  const main = settings.mainCurrency;

  const [period, setPeriod] = useState<Period>(() => currentPeriod('month', today));
  const [kind, setKind] = useState<KindFilter>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [currency, setCurrency] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Other screens open Operations with a ready-made filter (an account, a category and period...).
  // A new `n` stamp re-applies the same filter; derived during render so no effect is needed.
  const sig = [params.n, params.accountId, params.accountIds, params.categoryIds, params.kind, params.currency, params.g, params.d].join('|');
  const [seenSig, setSeenSig] = useState('');
  if (sig !== '|||||||' && sig !== seenSig) {
    setSeenSig(sig);
    setAccountIds(params.accountIds ? csv(params.accountIds) : params.accountId ? [params.accountId] : []);
    setCategoryIds(csv(params.categoryIds));
    setKind(KINDS.includes(params.kind as KindFilter) ? (params.kind as KindFilter) : 'all');
    setCurrency(params.currency || null);
    if (params.g && GRANULARITIES.includes(params.g as Granularity) && params.d) setPeriod({ g: params.g as Granularity, anchor: params.d });
    setShowFilters(false);
    setSearchOpen(false);
    setQuery('');
    setLimit(PAGE);
  }

  // While a text is typed, the search covers every period (and still respects the other filters).
  const searching = query.trim().length > 0;
  const range = rangeOf(period);
  const filter: TxFilter = {
    accountIds: accountIds.length ? accountIds : undefined,
    categoryIds: categoryIds.length ? categoryIds : undefined,
    currency: currency ?? undefined,
    kind: kind === 'all' ? undefined : kind,
    from: searching || period.g === 'all' ? undefined : range.from,
    to: searching || period.g === 'all' ? undefined : range.to,
    limit: searching ? undefined : limit,
  };
  const { data } = useTransactions(filter);
  const { accountMap, categoryMap } = maps(accounts, categories);
  const active = (accounts ?? []).filter((a) => !a.archived);
  const usable = (categories ?? []).filter((c) => !c.archived);

  const shown = useMemo(() => {
    const list = data ?? [];
    if (!searching) return list;
    return list.filter((x) => {
      const acc = accountMap.get(x.accountId);
      const cat = x.categoryId ? categoryMap.get(x.categoryId) : undefined;
      const kindName = x.kind === 'fee' ? t('common.fees') : x.kind.startsWith('transfer') ? t('op.transfer') : '';
      return matchesQuery(
        [x.note, acc?.name ?? '', cat ? categoryLabel(cat, t) : t('common.uncategorized'), kindName, x.date, x.currency, ...amountForms(x.amount, decimalsOf(x.currency)), money(x.amount, x.currency)],
        query,
      );
    });
  }, [data, searching, query, accountMap, categoryMap, t, money]);

  // Totals follow the same filters as the list. A single currency is shown as it is, otherwise everything is converted.
  const totals = useMemo(() => {
    const source = searching
      ? shown.map((x) => ({ accountId: x.accountId, currency: x.currency, amount: x.amount, date: x.date, kind: x.kind, categoryId: x.categoryId }))
      : statTxs.filter(
          (x) =>
            (!accountIds.length || accountIds.includes(x.accountId)) &&
            (!categoryIds.length || categoryIds.includes(x.categoryId ?? NO_CATEGORY)) &&
            (!currency || x.currency === currency) &&
            (kind === 'all' || x.kind === kind),
        );
    const r = searching ? WIDE : range;
    const currencies = new Set(source.filter((x) => x.date >= r.from && x.date <= r.to).map((x) => x.currency));
    const cur = currencies.size === 1 ? [...currencies][0] : main;
    return { cur, ...summarize(source, r, cur, book) };
  }, [searching, shown, statTxs, accountIds, categoryIds, currency, kind, range, main, book]);

  const activeFilters = [accountIds.length > 0, categoryIds.length > 0, !!currency].filter(Boolean).length;
  const reset = () => {
    setKind('all'); setAccountIds([]); setCategoryIds([]); setCurrency(null);
    if (params.accountId || params.categoryIds || params.accountIds || params.currency) router.setParams({ accountId: undefined, accountIds: undefined, categoryIds: undefined, currency: undefined });
  };
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setLimit(PAGE); };
  const closeSearch = () => { setSearchOpen(false); setQuery(''); };

  const loupe = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('op.search')}
      onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
      hitSlop={8}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: searchOpen ? theme.accent : theme.backgroundElement }}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={searchOpen ? theme.onAccent : theme.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3" />
      </Svg>
    </Pressable>
  );

  const header = (
    <View style={{ gap: Spacing.two, paddingBottom: Spacing.two }}>
      <ScreenHeader title={t('tab.operations')} right={loupe} />
      {searchOpen ? (
        <View style={{ gap: 4 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder={t('op.searchHint')}
            placeholderTextColor={theme.textSecondary}
            returnKeyType="search"
            style={{ minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, paddingHorizontal: 14, color: theme.text, fontSize: 16 }}
          />
          {searching ? <Txt variant="caption" color="textSecondary">{t('op.searchAll')} · {shown.length}</Txt> : null}
        </View>
      ) : null}
      {searching ? null : <PeriodBar value={period} onChange={change(setPeriod)} />}
      <Segmented<KindFilter>
        value={kind}
        onChange={change(setKind)}
        options={[
          { value: 'all', label: t('common.all') },
          { value: 'expense', label: t('op.expense') },
          { value: 'income', label: t('op.income') },
          { value: 'transfer', label: t('op.transfer') },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip label={`${t('op.filters')}${activeFilters ? ` · ${activeFilters}` : ''} ▾`} selected={activeFilters > 0} onPress={() => setShowFilters(true)} />
        {currency ? <Chip label={`${currency} ✕`} selected onPress={() => setCurrency(null)} /> : null}
        {activeFilters > 0 || kind !== 'all' ? (
          <Pressable onPress={reset} accessibilityRole="button"><Text style={{ color: theme.accent, fontWeight: '600' }}>{t('op.reset')}</Text></Pressable>
        ) : null}
      </View>
      <FilterPopup
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        accounts={active}
        accountIds={accountIds}
        onAccounts={change(setAccountIds)}
        categories={kind === 'transfer' ? undefined : usable}
        categoryIds={categoryIds}
        onCategories={change(setCategoryIds)}
        noneId={NO_CATEGORY}
      />
      {kind !== 'transfer' ? <TotalsStrip expense={totals.expense} income={totals.income} net={totals.net} currency={totals.cur} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + Spacing.three, paddingHorizontal: Spacing.three, paddingBottom: insets.bottom + 96 }}
        data={shown}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={<EmptyState title={t('op.noResults')} />}
        renderItem={({ item }: { item: Transaction }) => <TxRow tx={item} accounts={accountMap} categories={categoryMap} book={book} />}
        onEndReached={() => { if (!searching && (data?.length ?? 0) >= limit) setLimit((l) => l + PAGE); }}
        onEndReachedThreshold={0.5}
      />
      <AddFab />
    </View>
  );
}
