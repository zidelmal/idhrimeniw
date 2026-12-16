import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BarSeries, Legend } from '@/components/charts';
import { PeriodBar } from '@/components/period-bar';
import { OperationsSheet } from '@/components/operations-sheet';
import { categoryLabel, IconBadge } from '@/components/pickers';
import { TotalsStrip } from '@/components/totals-strip';
import { Button, Card, EmptyState, Screen, Section, Txt } from '@/components/ui';
import { useAccounts, useCategories, useRateBook, useStatTxs } from '@/db/hooks';
import { NO_CATEGORY, type TxFilter } from '@/db/repo';
import { computeBalances } from '@/engine/balances';
import { decimalsOf } from '@/engine/currencies';
import { buckets, currentPeriod, periodLabel, rangeOf, type Period } from '@/engine/period';
import { byCategory, summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/lib/dates';
import { nextStamp } from '@/lib/nav';
import { useApp } from '@/providers/app-provider';

/** One account: balance, what came in and went out over a period, where the money goes, and shortcuts. */
export default function AccountDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, settings, locale } = useApp();
  const theme = useTheme();
  const today = todayISO();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);
  const { txs, statTxs } = useStatTxs();
  const book = useRateBook();
  const [period, setPeriod] = useState<Period>(() => currentPeriod('month', today));
  const [drill, setDrill] = useState<{ title: string; filter: TxFilter } | null>(null);
  const account = (accounts ?? []).find((a) => a.id === id);
  const mine = useMemo(() => statTxs.filter((x) => x.accountId === id), [statTxs, id]);

  const model = useMemo(() => {
    if (!account) return null;
    const cur = account.currency;
    const earliest = mine.reduce((m, x) => (x.date < m ? x.date : m), today);
    const full = period.g === 'all' ? { from: earliest, to: today } : rangeOf(period);
    const range = { from: full.from, to: full.to > today ? today : full.to };
    return {
      balance: computeBalances([account], (txs ?? []).filter((x) => x.accountId === id), today).get(account.id) ?? 0,
      summary: summarize(mine, range, cur, book),
      flow: buckets(period, earliest, today, locale).map((b) => ({ b, s: summarize(mine, b, cur, book) })),
      cats: byCategory(mine, 'expense', range, cur, book).slice(0, 5),
    };
  }, [account, mine, txs, id, period, book, locale, today]);

  if (!account || !model) return <Screen><EmptyState title={t('common.empty')} /></Screen>;

  const cur = account.currency;
  const main = settings.mainCurrency;
  const equivalent = cur === main ? null : book.convert(model.balance, cur, main, today);
  const fmt = (v: number) => money(v, cur);
  const open = (extra: Record<string, string> = {}) =>
    router.push({ pathname: '/operations', params: { accountIds: account.id, g: period.g, d: period.anchor, ...extra, n: nextStamp() } });
  const openCategory = (categoryId: string | null, name: string) => {
    const r = rangeOf(period);
    setDrill({
      title: `${name} · ${period.g === 'all' ? t('per.all') : periodLabel(period, locale)}`,
      filter: { accountIds: [account.id], kind: 'expense', categoryIds: [categoryId ?? NO_CATEGORY], from: period.g === 'all' ? undefined : r.from, to: period.g === 'all' ? undefined : r.to },
    });
  };
  const catById = new Map((categories ?? []).map((c) => [c.id, c]));

  return (
    <Screen style={{ paddingTop: 12 }}>
      <Stack.Screen options={{ headerShown: true, title: account.name }} />
      <Card style={{ backgroundColor: theme.hero, borderColor: theme.hero }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconBadge icon={account.icon} color={account.color} size={44} />
          <View style={{ flex: 1 }}>
            <Txt style={{ color: theme.onHero, fontWeight: '700' }} numberOfLines={1}>{account.name}</Txt>
            <Txt variant="caption" style={{ color: theme.onHero, opacity: 0.85 }}>{t(`account.type.${account.type}`)} · {cur}</Txt>
          </View>
        </View>
        <Txt style={{ color: theme.onHero, fontSize: 34, lineHeight: 42, fontWeight: '800', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>{money(model.balance, cur)}</Txt>
        {equivalent !== null ? <Txt variant="caption" style={{ color: theme.gold }}>{`≈ ${money(equivalent, main)}`}</Txt> : null}
      </Card>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={t('acc.newOp')} onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: 'new', accountId: account.id } })} style={{ flex: 1 }} />
        <Button label={t('acc.edit')} variant="secondary" onPress={() => router.push(`/account/${account.id}`)} style={{ flex: 1 }} />
      </View>

      <PeriodBar value={period} onChange={setPeriod} />
      <TotalsStrip expense={model.summary.expense} income={model.summary.income} net={model.summary.net} currency={cur} />

      {model.summary.count === 0 ? (
        <EmptyState title={t('stats.noData')} />
      ) : (
        <>
          <Card>
            <BarSeries
              data={model.flow.map(({ b, s }) => ({ key: b.key, label: b.label, fullLabel: b.fullLabel, values: [s.expense, s.income] }))}
              colors={[theme.negative, theme.positive]}
              decimals={decimalsOf(cur)}
              fmt={fmt}
            />
            <Legend items={[{ color: theme.negative, label: t('op.expenses') }, { color: theme.positive, label: t('op.income2') }]} />
          </Card>
          {model.cats.length > 0 ? (
            <Section title={t('acc.topCategories')}>
              <Card style={{ gap: 4 }}>
                {model.cats.map((c) => {
                  const cat = c.categoryId ? catById.get(c.categoryId) : undefined;
                  return (
                    <Pressable key={c.categoryId ?? 'none'} accessibilityRole="button" onPress={() => openCategory(c.categoryId, cat ? categoryLabel(cat, t) : t('common.uncategorized'))} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                      <IconBadge icon={cat?.icon ?? '❔'} iconType={cat?.iconType} color={cat?.color ?? '#8e8e93'} size={32} />
                      <Txt style={{ flex: 1 }} numberOfLines={1}>{cat ? categoryLabel(cat, t) : t('common.uncategorized')}</Txt>
                      <Txt variant="amount">{fmt(c.total)}</Txt>
                    </Pressable>
                  );
                })}
              </Card>
            </Section>
          ) : null}
        </>
      )}
      <Button label={t('acc.allOps')} variant="secondary" onPress={() => open()} />
      <OperationsSheet visible={drill !== null} onClose={() => setDrill(null)} title={drill?.title ?? ''} filter={drill?.filter ?? {}} />
    </Screen>
  );
}
