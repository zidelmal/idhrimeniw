import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountPicker, CategoryPicker, DateField } from '@/components/pickers';
import { maps, TxRow } from '@/components/tx-row';
import { Button, Card, Chip, EmptyState, Field, ScreenHeader, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useTransactions } from '@/db/hooks';
import type { TxFilter } from '@/db/repo';
import type { Transaction } from '@/db/types';
import { parseAmount } from '@/engine/money';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

type KindFilter = 'all' | 'expense' | 'income' | 'transfer';
const PAGE = 60;

export default function Operations() {
  const { t, settings } = useApp();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ accountId?: string }>();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);

  const [text, setText] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const effectiveAccount = accountId ?? params.accountId ?? null;
  const filter: TxFilter = {
    accountId: effectiveAccount ?? undefined,
    categoryId: categoryId ?? undefined,
    kind: kind === 'all' ? undefined : kind,
    text: text || undefined,
    from: from || undefined,
    to: to || undefined,
    minAmount: min ? (parseAmount(min, settings.mainCurrency) ?? undefined) : undefined,
    maxAmount: max ? (parseAmount(max, settings.mainCurrency) ?? undefined) : undefined,
    limit,
  };
  const { data } = useTransactions(filter);
  const { accountMap, categoryMap } = maps(accounts, categories);
  const active = (accounts ?? []).filter((a) => !a.archived);
  const catKind = kind === 'income' ? 'income' : 'expense';

  const reset = () => {
    setText(''); setKind('all'); setAccountId(null); setCategoryId(null); setFrom(''); setTo(''); setMin(''); setMax('');
    router.setParams({ accountId: undefined });
  };

  const header = (
    <View style={{ gap: Spacing.two, paddingBottom: Spacing.two }}>
      <ScreenHeader title={t('tab.operations')} right={<Button label="＋" onPress={() => router.push('/transaction/new')} style={{ minHeight: 40, paddingHorizontal: 18 }} />} />
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={t('op.searchNotes')}
        placeholderTextColor={theme.textSecondary}
        returnKeyType="search"
        style={{ minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, paddingHorizontal: 14, color: theme.text, fontSize: 16 }}
      />
      <Segmented<KindFilter>
        value={kind}
        onChange={(k) => { setKind(k); setCategoryId(null); }}
        options={[
          { value: 'all', label: t('common.all') },
          { value: 'expense', label: t('op.expense') },
          { value: 'income', label: t('op.income') },
          { value: 'transfer', label: t('op.transfer') },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center' }}>
        <Chip label={`${t('op.filters')} ${showFilters ? '▲' : '▼'}`} onPress={() => setShowFilters((s) => !s)} />
        {effectiveAccount ? <Chip label={`${accountMap.get(effectiveAccount)?.name ?? ''} ✕`} selected onPress={() => { setAccountId(null); router.setParams({ accountId: undefined }); }} /> : null}
        <Pressable onPress={reset} accessibilityRole="button"><Text style={{ color: theme.accent, fontWeight: '600' }}>{t('op.reset')}</Text></Pressable>
      </View>
      {showFilters ? (
        <Card>
          <AccountPicker accounts={active} value={effectiveAccount} onChange={(id) => setAccountId(id)} label={t('op.account')} />
          {kind !== 'transfer' ? (
            <CategoryPicker categories={(categories ?? []).filter((c) => c.kind === catKind && !c.archived)} value={categoryId} onChange={setCategoryId} label={t('op.category')} />
          ) : null}
          <DateField label={t('op.from')} value={from || ''} onChange={setFrom} />
          <DateField label={t('op.to')} value={to || ''} onChange={setTo} />
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <View style={{ flex: 1 }}><Field label={t('op.minAmount')} value={min} onChangeText={setMin} keyboardType="decimal-pad" /></View>
            <View style={{ flex: 1 }}><Field label={t('op.maxAmount')} value={max} onChangeText={setMax} keyboardType="decimal-pad" /></View>
          </View>
        </Card>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + Spacing.three, paddingHorizontal: Spacing.three, paddingBottom: insets.bottom + 96 }}
      data={data ?? []}
      keyExtractor={(x) => x.id}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={<EmptyState title={t('op.noResults')} />}
      renderItem={({ item }: { item: Transaction }) => <TxRow tx={item} accounts={accountMap} categories={categoryMap} />}
      onEndReached={() => { if ((data?.length ?? 0) >= limit) setLimit((l) => l + PAGE); }}
      onEndReachedThreshold={0.5}
    />
  );
}

