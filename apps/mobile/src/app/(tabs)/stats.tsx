import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Donut, BarSeries, Legend, LineChart } from '@/components/charts';
import { PeriodBar } from '@/components/period-bar';
import { OperationsSheet } from '@/components/operations-sheet';
import { categoryLabel, FilterPopup, IconBadge, Popup } from '@/components/pickers';
import { TotalsStrip } from '@/components/totals-strip';
import { Banner, Card, Chip, EmptyState, Screen, ScreenHeader, Section, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useRateBook, useStatTxs } from '@/db/hooks';
import { NO_CATEGORY, type TxFilter } from '@/db/repo';
import type { Category } from '@/db/types';
import { decimalsOf } from '@/engine/currencies';
import { buckets, currentPeriod, periodLabel, rangeOf, shiftPeriod, type DateRange, type Period } from '@/engine/period';
import { byCategory, changeRatio, monthKey, netWorthSeries, summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

type ChartView = 'expenseCats' | 'incomeCats' | 'expenseFlow' | 'incomeFlow' | 'cashflow' | 'accounts' | 'netWorth';
const VIEWS: ChartView[] = ['expenseCats', 'incomeCats', 'expenseFlow', 'incomeFlow', 'cashflow', 'accounts', 'netWorth'];
const FALLBACK = ['#34c759', '#ff9500', '#5856d6', '#007aff', '#ff2d55', '#af52de', '#32ade6', '#a2845e'];

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function Stats() {
  const { t, money, settings, locale } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const today = todayISO();
  const { statTxs: allStatTxs, txs: allTxs } = useStatTxs();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);
  const book = useRateBook();
  const [period, setPeriod] = useState<Period>(() => currentPeriod('month', today));
  const [view, setView] = useState<ChartView>('expenseCats');
  const [pickView, setPickView] = useState(false);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [drill, setDrill] = useState<{ title: string; filter: TxFilter } | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);

  const selected = useMemo(() => new Set(accountIds), [accountIds]);
  // One currency can be shown as it is, with no conversion (none chosen = everything converted to the main currency).
  const currencies = useMemo(() => [...new Set((accounts ?? []).filter((a) => !a.archived).map((a) => a.currency))].sort((a, b) => (a === main ? -1 : b === main ? 1 : a.localeCompare(b))), [accounts, main]);
  const activeCurrency = currency && currencies.includes(currency) ? currency : null;
  const cur = activeCurrency ?? main;
  const statTxs = useMemo(
    () => allStatTxs.filter((x) => (!accountIds.length || selected.has(x.accountId)) && (!activeCurrency || x.currency === activeCurrency)),
    [allStatTxs, accountIds, selected, activeCurrency],
  );
  const txs = useMemo(
    () => (allTxs ?? []).filter((x) => (!accountIds.length || selected.has(x.accountId)) && (!activeCurrency || x.currency === activeCurrency)),
    [allTxs, accountIds, selected, activeCurrency],
  );
  const scopedAccounts = useMemo(
    () => (accounts ?? []).filter((a) => (!accountIds.length || selected.has(a.id)) && (!activeCurrency || a.currency === activeCurrency)),
    [accounts, accountIds, selected, activeCurrency],
  );
  const catMap = useMemo(() => new Map<string, Category>((categories ?? []).map((c) => [c.id, c])), [categories]);
  const decimals = decimalsOf(cur);

  const model = useMemo(() => {
    const earliest = statTxs.reduce((m, x) => (x.date < m ? x.date : m), today);
    const full = period.g === 'all' ? { from: earliest, to: today } : rangeOf(period);
    const range: DateRange = { from: full.from, to: full.to > today ? today : full.to };
    const prevRange = period.g === 'all' || period.g === 'day' ? null : rangeOf(shiftPeriod(period, -1));
    const slices = buckets(period, earliest, today, locale);
    const flow = slices.map((b) => ({ b, s: summarize(statTxs, b, cur, book) }));
    const endMonth = monthKey(range.to);
    const monthsBack = period.g === 'year' ? 12 : period.g === 'all' ? Math.min(24, Math.max(2, slices.length)) : 6;
    return {
      range,
      summary: summarize(statTxs, range, cur, book),
      prev: prevRange ? summarize(statTxs, prevRange, cur, book) : null,
      expenseCats: byCategory(statTxs, 'expense', range, cur, book),
      incomeCats: byCategory(statTxs, 'income', range, cur, book),
      flow,
      perAccount: scopedAccounts
        .map((a) => ({ account: a, s: summarize(statTxs.filter((x) => x.accountId === a.id), range, cur, book) }))
        .filter((x) => x.s.count > 0),
      worth: netWorthSeries(scopedAccounts, txs, endMonth <= currentMonth() ? endMonth : currentMonth(), Math.max(2, monthsBack), cur, book),
    };
  }, [statTxs, txs, scopedAccounts, period, cur, book, locale, today]);

  const { summary: s, prev } = model;
  const hasData = s.count > 0;
  const expenseChange = prev ? changeRatio(s.expense, prev.expense) : null;
  const money0 = (v: number) => money(v, cur);

  const catColor = (id: string | null, i: number) => (id ? catMap.get(id)?.color : undefined) ?? FALLBACK[i % FALLBACK.length];
  const catName = (id: string | null) => {
    const c = id ? catMap.get(id) : undefined;
    return c ? categoryLabel(c, t) : t('common.uncategorized');
  };

  // Tapping a category, a slice or an account opens a window with the matching operations,
  // so closing it lands back here with the same period and filters.
  const open = (title: string, extra: TxFilter) => {
    const r = rangeOf(period);
    setDrill({
      title: `${title} · ${period.g === 'all' ? t('per.all') : periodLabel(period, locale)}`,
      filter: {
        accountIds: accountIds.length ? accountIds : undefined,
        currency: activeCurrency ?? undefined,
        from: period.g === 'all' ? undefined : r.from,
        to: period.g === 'all' ? undefined : r.to,
        ...extra,
      },
    });
  };
  const openCategory = (kind: 'expense' | 'income', id: string | null) => open(catName(id), { kind, categoryIds: [id ?? NO_CATEGORY] });

  const catView = (kind: 'expense' | 'income') => {
    const items = kind === 'expense' ? model.expenseCats : model.incomeCats;
    if (items.length === 0) return <EmptyState title={t('stats.noData')} />;
    return (
      <Card>
        <Donut
          slices={items.map((c, i) => ({ key: c.categoryId ?? NO_CATEGORY, value: c.total, color: catColor(c.categoryId, i) }))}
          center={money0(kind === 'expense' ? s.expense : s.income)}
          size={190}
          onSlicePress={(key) => openCategory(kind, key === NO_CATEGORY ? null : key)}
        />
        <View style={{ gap: 4 }}>
          {items.slice(0, 12).map((c, i) => {
            const cat = c.categoryId ? catMap.get(c.categoryId) : undefined;
            return (
              <Pressable key={c.categoryId ?? NO_CATEGORY} accessibilityRole="button" onPress={() => openCategory(kind, c.categoryId)} style={{ gap: 4, paddingVertical: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <IconBadge icon={cat?.icon ?? '❔'} iconType={cat?.iconType} color={catColor(c.categoryId, i)} size={32} />
                  <Txt style={{ flex: 1 }} numberOfLines={1}>{catName(c.categoryId)}</Txt>
                  <Txt variant="amount">{money0(c.total)}</Txt>
                  <Txt variant="caption" color="textSecondary" style={{ width: 40, textAlign: 'right' }}>{pct(c.share)}</Txt>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.backgroundElement }}>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, c.share * 100)}%`, backgroundColor: catColor(c.categoryId, i) }} />
                </View>
              </Pressable>
            );
          })}
        </View>
        <Txt variant="caption" color="textSecondary">{t('stats.seeOps')}</Txt>
      </Card>
    );
  };

  const flowData = (pick: (x: { income: number; expense: number }) => number[]) =>
    model.flow.map(({ b, s: x }) => ({ key: b.key, label: b.label, fullLabel: b.fullLabel, values: pick(x) }));

  const body = () => {
    if (!hasData && view !== 'netWorth') return <EmptyState title={t('stats.noData')} />;
    switch (view) {
      case 'expenseCats': return catView('expense');
      case 'incomeCats': return catView('income');
      case 'expenseFlow':
        return <Card><BarSeries data={flowData((x) => [x.expense])} colors={[theme.negative]} decimals={decimals} fmt={money0} /></Card>;
      case 'incomeFlow':
        return <Card><BarSeries data={flowData((x) => [x.income])} colors={[theme.positive]} decimals={decimals} fmt={money0} /></Card>;
      case 'cashflow':
        return (
          <Card>
            <BarSeries data={flowData((x) => [x.expense, x.income])} colors={[theme.negative, theme.positive]} decimals={decimals} fmt={money0} />
            <Legend items={[{ color: theme.negative, label: t('op.expenses') }, { color: theme.positive, label: t('op.income2') }]} />
          </Card>
        );
      case 'accounts':
        return (
          <Card>
            <BarSeries
              data={model.perAccount.map(({ account, s: x }) => ({ key: account.id, label: account.name.slice(0, 6), fullLabel: account.name, values: [x.expense, x.income] }))}
              colors={[theme.negative, theme.positive]}
              decimals={decimals}
              fmt={money0}
            />
            <View style={{ gap: 2 }}>
              {model.perAccount.map(({ account, s: x }) => (
                <Pressable key={account.id} accessibilityRole="button" onPress={() => open(account.name, { accountIds: [account.id] })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                  <IconBadge icon={account.icon} color={account.color} size={32} />
                  <Txt style={{ flex: 1 }} numberOfLines={1}>{account.name}</Txt>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Txt variant="caption" style={{ color: theme.negative }}>{`-${money0(x.expense)}`}</Txt>
                    <Txt variant="caption" style={{ color: theme.positive }}>{`+${money0(x.income)}`}</Txt>
                  </View>
                </Pressable>
              ))}
            </View>
            <Txt variant="caption" color="textSecondary">{t('stats.seeOps')}</Txt>
          </Card>
        );
      case 'netWorth':
        return (
          <Card>
            <LineChart
              points={model.worth.map((w) => ({
                key: w.month,
                label: new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(`${w.month}-15T12:00:00`)),
                fullLabel: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(`${w.month}-15T12:00:00`)),
                value: w.total,
              }))}
              color={theme.accent}
              decimals={decimals}
              fmt={money0}
            />
          </Card>
        );
    }
  };

  const detail = [
    s.savingsRate === null ? null : `${t('stats.savingsRate')} ${pct(s.savingsRate)}`,
    `${t('stats.avgDaily')} ${money0(s.avgDailyExpense)}`,
    expenseChange === null ? null : `${t('home.expenses')} ${expenseChange > 0 ? '+' : ''}${pct(expenseChange)} ${t('stats.vsPrevious')}`,
  ].filter(Boolean).join(' · ');

  return (
    <Screen tabs fab>
      <ScreenHeader title={t('stats.title')} />
      <PeriodBar value={period} onChange={setPeriod} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two, alignItems: 'center' }}>
        <Chip label={`${t('op.filters')}${accountIds.length ? ` · ${accountIds.length}` : ''} ▾`} selected={accountIds.length > 0} onPress={() => setShowFilters(true)} />
        {currencies.length > 1 ? (
          <>
            <Chip label={t('stats.allCurrencies', { currency: main })} selected={!activeCurrency} onPress={() => setCurrency(null)} />
            {currencies.map((c) => <Chip key={c} label={t('stats.onlyCurrency', { currency: c })} selected={activeCurrency === c} onPress={() => setCurrency(c)} />)}
          </>
        ) : null}
      </ScrollView>
      <FilterPopup visible={showFilters} onClose={() => setShowFilters(false)} accounts={(accounts ?? []).filter((a) => !a.archived)} accountIds={accountIds} onAccounts={setAccountIds} />
      <OperationsSheet visible={drill !== null} onClose={() => setDrill(null)} title={drill?.title ?? ''} filter={drill?.filter ?? {}} />

      {s.unconverted > 0 ? <Banner text={t('stats.unconverted', { count: s.unconverted })} /> : null}

      <TotalsStrip expense={s.expense} income={s.income} net={s.net} currency={cur} />
      {hasData ? <Txt variant="caption" color="textSecondary" style={{ textAlign: 'center' }}>{detail}</Txt> : null}
      {activeCurrency ? <Txt variant="caption" color="textSecondary" style={{ textAlign: 'center' }}>{t('stats.inCurrency', { currency: activeCurrency })}</Txt> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('stats.chart')}
        onPress={() => setPickView(true)}
        style={{ minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
        <Txt style={{ fontWeight: '600' }}>{t(`stats.v.${view}`)}</Txt>
        <Txt color="textSecondary">▾</Txt>
      </Pressable>
      <Popup visible={pickView} onClose={() => setPickView(false)} title={t('stats.chart')}>
        {VIEWS.map((v) => (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: view === v }} onPress={() => { setView(v); setPickView(false); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14 }}>
            <Txt style={{ fontWeight: view === v ? '700' : '400' }}>{t(`stats.v.${v}`)}</Txt>
            {view === v ? <Txt color="accent">✓</Txt> : null}
          </Pressable>
        ))}
      </Popup>

      <Section>{body()}</Section>
    </Screen>
  );
}
