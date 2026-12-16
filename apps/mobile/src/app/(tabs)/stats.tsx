import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { toMajor } from '@/engine/money';
import { Donut, GroupedBars, Legend, LineChart, MiniBars } from '@/components/charts';
import { AccountMultiPicker, categoryLabel, IconBadge } from '@/components/pickers';
import { Banner, Card, Chip, EmptyState, Screen, ScreenHeader, Section, Segmented, Txt } from '@/components/ui';
import { useAccounts, useCategories, useRateBook, useStatTxs } from '@/db/hooks';
import type { Category } from '@/db/types';
import {
  addMonths, byCategory, changeRatio, dailyExpenses, daysInRange, monthKey, monthlySeries,
  monthRange, netWorthSeries, previousRange, summarize, type DateRange,
} from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

type Period = 'month' | '3m' | 'year' | 'all';
const FALLBACK = ['#34c759', '#ff9500', '#5856d6', '#007aff', '#ff2d55', '#af52de', '#32ade6', '#a2845e'];

const pct = (n: number) => `${Math.round(n * 100)}%`;
const shortMonth = (m: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(`${m}-15T12:00:00`));

export default function Stats() {
  const { t, money, settings, locale } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const { statTxs: allStatTxs, txs: allTxs } = useStatTxs();
  const { data: accounts } = useAccounts(true);
  const { data: categories } = useCategories(true);
  const book = useRateBook();
  const [period, setPeriod] = useState<Period>('month');
  const [month, setMonth] = useState(currentMonth());
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  // Account filter: statistics and net worth only look at the chosen accounts (none chosen = all).
  const selected = useMemo(() => new Set(accountIds), [accountIds]);
  const statTxs = useMemo(() => (accountIds.length ? allStatTxs.filter((x) => selected.has(x.accountId)) : allStatTxs), [allStatTxs, accountIds, selected]);
  const txs = useMemo(() => (accountIds.length ? (allTxs ?? []).filter((x) => selected.has(x.accountId)) : allTxs), [allTxs, accountIds, selected]);
  const scopedAccounts = useMemo(() => (accountIds.length ? (accounts ?? []).filter((a) => selected.has(a.id)) : (accounts ?? [])), [accounts, accountIds, selected]);

  const catMap = useMemo(() => new Map<string, Category>((categories ?? []).map((c) => [c.id, c])), [categories]);

  const model = useMemo(() => {
    const today = todayISO();
    const cur = currentMonth();
    const earliest = statTxs.reduce((m, x) => (x.date < m ? x.date : m), today);
    let range: DateRange;
    let months: number;
    let endMonth = cur;
    if (period === 'month') {
      range = monthRange(month);
      months = 6;
      endMonth = month;
    } else if (period === '3m') {
      range = { from: `${addMonths(cur, -2)}-01`, to: today };
      months = 6;
    } else if (period === 'year') {
      range = { from: `${addMonths(cur, -11)}-01`, to: today };
      months = 12;
    } else {
      range = { from: earliest, to: today };
      const [ey, em] = monthKey(earliest).split('-').map(Number);
      const [cy, cm] = cur.split('-').map(Number);
      months = Math.min(24, Math.max(2, (cy - ey) * 12 + (cm - em) + 1));
    }
    const effectiveTo = range.to > today && period !== 'month' ? today : range.to;
    const r = { ...range, to: effectiveTo };
    const summary = summarize(statTxs, r, main, book);
    const prev = summarize(statTxs, previousRange(r), main, book);
    return {
      range: r,
      summary,
      prev,
      expenseCats: byCategory(statTxs, 'expense', r, main, book),
      incomeCats: byCategory(statTxs, 'income', r, main, book),
      monthly: monthlySeries(statTxs, endMonth, months, main, book),
      worth: netWorthSeries(scopedAccounts, txs ?? [], endMonth, Math.max(2, months), main, book),
      daily: daysInRange(r) <= 93 ? dailyExpenses(statTxs, r, main, book) : null,
    };
  }, [statTxs, txs, scopedAccounts, period, month, main, book]);

  const { summary: s, prev } = model;
  const hasData = s.count > 0;
  const expenseChange = changeRatio(s.expense, prev.expense);

  const catColor = (id: string | null, i: number) => (id ? catMap.get(id)?.color : undefined) ?? FALLBACK[i % FALLBACK.length];
  const catName = (id: string | null) => {
    const c = id ? catMap.get(id) : undefined;
    return c ? categoryLabel(c, t) : t('common.uncategorized');
  };

  const catList = (items: typeof model.expenseCats) => (
    <View style={{ gap: 10 }}>
      {items.slice(0, 8).map((c, i) => {
        const cat = c.categoryId ? catMap.get(c.categoryId) : undefined;
        return (
          <View key={c.categoryId ?? 'none'} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconBadge icon={cat?.icon ?? '❔'} iconType={cat?.iconType} color={catColor(c.categoryId, i)} size={32} />
              <Txt style={{ flex: 1 }} numberOfLines={1}>{catName(c.categoryId)}</Txt>
              <Txt variant="amount">{money(c.total, main)}</Txt>
              <Txt variant="caption" color="textSecondary" style={{ width: 40, textAlign: 'right' }}>{pct(c.share)}</Txt>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.backgroundElement }}>
              <View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, c.share * 100)}%`, backgroundColor: catColor(c.categoryId, i) }} />
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <Screen tabs fab>
      <ScreenHeader title={t('stats.title')} />
      <Segmented<Period>
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'month', label: t('stats.period.month') },
          { value: '3m', label: t('stats.period.3m') },
          { value: 'year', label: t('stats.period.year') },
          { value: 'all', label: t('stats.period.all') },
        ]}
      />
      {period === 'month' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={12} onPress={() => setMonth(addMonths(month, -1))}><Txt variant="title" color="accent">‹</Txt></Pressable>
          <Txt variant="headline">{new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00`))}</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={12} disabled={month >= currentMonth()} onPress={() => setMonth(addMonths(month, 1))}>
            <Txt variant="title" color="accent" style={{ opacity: month >= currentMonth() ? 0.3 : 1 }}>›</Txt>
          </Pressable>
        </View>
      ) : null}

      <View style={{ gap: Spacing.two }}>
        <View style={{ flexDirection: 'row' }}>
          <Chip label={`${t('op.filters')}${accountIds.length ? ' · 1' : ''} ${showFilters ? '▲' : '▼'}`} selected={accountIds.length > 0} onPress={() => setShowFilters((v) => !v)} />
        </View>
        {showFilters ? (
          <Card>
            <AccountMultiPicker accounts={(accounts ?? []).filter((a) => !a.archived)} value={accountIds} onChange={setAccountIds} label={t('op.accounts')} />
          </Card>
        ) : null}
      </View>

      {s.unconverted > 0 ? <Banner text={t('stats.unconverted', { count: s.unconverted })} /> : null}

      {!hasData ? (
        <EmptyState title={t('stats.noData')} />
      ) : (
        <>
          <Section title={t('stats.summary')}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View><Txt variant="caption" color="textSecondary">{t('home.income')}</Txt><Txt variant="amount" style={{ color: theme.positive }}>{money(s.income, main)}</Txt></View>
                <View style={{ alignItems: 'flex-end' }}><Txt variant="caption" color="textSecondary">{t('home.expenses')}</Txt><Txt variant="amount" style={{ color: theme.negative }}>{money(s.expense, main)}</Txt></View>
              </View>
              <View style={{ height: 1, backgroundColor: theme.border }} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View><Txt variant="caption" color="textSecondary">{t('home.balance')}</Txt><Txt variant="amount" style={{ color: s.net >= 0 ? theme.positive : theme.negative }}>{money(s.net, main)}</Txt></View>
                <View style={{ alignItems: 'flex-end' }}><Txt variant="caption" color="textSecondary">{t('stats.savingsRate')}</Txt><Txt variant="amount">{s.savingsRate === null ? '—' : pct(s.savingsRate)}</Txt></View>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View><Txt variant="caption" color="textSecondary">{t('stats.avgDaily')}</Txt><Txt variant="amount">{money(s.avgDailyExpense, main)}</Txt></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt variant="caption" color="textSecondary">{t('home.expenses')} {t('stats.vsPrevious')}</Txt>
                  <Txt variant="amount" style={{ color: expenseChange === null ? theme.text : expenseChange > 0 ? theme.negative : theme.positive }}>
                    {expenseChange === null ? '—' : `${expenseChange > 0 ? '+' : ''}${pct(expenseChange)}`}
                  </Txt>
                </View>
              </View>
            </Card>
          </Section>

          {model.expenseCats.length > 0 ? (
            <Section title={t('stats.byCategory')}>
              <Card>
                <Donut
                  slices={model.expenseCats.map((c, i) => ({ key: c.categoryId ?? 'none', value: c.total, color: catColor(c.categoryId, i) }))}
                  center={money(s.expense, main)}
                  size={200}
                />
                {catList(model.expenseCats)}
              </Card>
            </Section>
          ) : null}

          {model.incomeCats.length > 0 ? (
            <Section title={t('stats.incomeByCategory')}>
              <Card>{catList(model.incomeCats)}</Card>
            </Section>
          ) : null}

          <Section title={t('stats.monthly')}>
            <Card>
              <GroupedBars data={model.monthly.map((m) => ({ label: shortMonth(m.month, locale), a: m.income, b: m.expense }))} colorA={theme.positive} colorB={theme.negative} />
              <Legend items={[{ color: theme.positive, label: t('home.income') }, { color: theme.negative, label: t('home.expenses') }]} />
            </Card>
          </Section>

          <Section title={t('stats.netWorth')}>
            <Card>
              <LineChart points={model.worth.map((w) => ({ label: shortMonth(w.month, locale), value: toMajor(w.total, main) }))} color={theme.accent} />
              <Txt variant="caption" color="textSecondary">{money(model.worth[model.worth.length - 1]?.total ?? 0, main)}</Txt>
            </Card>
          </Section>

          {model.daily ? (
            <Section title={t('stats.daily')}>
              <Card><MiniBars values={model.daily.map((d) => d.expense)} color={theme.negative} /></Card>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}

