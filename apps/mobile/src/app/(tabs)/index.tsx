import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { CurrencyBreakdown, type CurrencyShare } from '@/components/currency-breakdown';
import { maps, TxRow } from '@/components/tx-row';
import { Banner, Button, Card, Divider, EmptyState, Screen, Section, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useRateBook, useStatTxs } from '@/db/hooks';
import { backupStatus } from '@/engine/backup-status';
import { computeBalances, computeNetWorth } from '@/engine/balances';
import { monthRange, summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, todayISO } from '@/lib/dates';
import { showError } from '@/lib/errors';
import { refreshRates } from '@/lib/refresh-rates';
import { useApp } from '@/providers/app-provider';

export default function Home() {
  const { t, amount: money, settings, update } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const { data: accounts, loading } = useAccounts();
  const { data: categories } = useCategories(true);
  const { txs, statTxs } = useStatTxs();
  const book = useRateBook();
  const today = todayISO();
  const db = useSQLiteContext();
  const [fetching, setFetching] = useState(false);
  const [showCurrencies, setShowCurrencies] = useState(false);

  const fetchRates = async () => {
    setFetching(true);
    try {
      const r = await refreshRates(db, main);
      if (r.status === 'failed') showError(t('home.fetchRates'), new Error(t('rates.online.failed')));
      else if (r.unavailable.length) showError(t('home.fetchRates'), new Error(t('rates.online.unavailable', { currencies: r.unavailable.join(', ') })));
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setFetching(false);
    }
  };

  const view = useMemo(() => {
    const list = accounts ?? [];
    const balances = computeBalances(list, txs ?? [], today);
    return {
      balances,
      net: computeNetWorth(list, balances, main, book, today),
      month: summarize(statTxs, monthRange(currentMonth()), main, book),
    };
  }, [accounts, txs, statTxs, main, book, today]);

  const shares: CurrencyShare[] = useMemo(
    () =>
      [...view.net.perCurrency.entries()]
        .map(([currency, native]) => ({ currency, native, converted: currency === main ? native : book.convert(native, currency, main, today) }))
        .sort((a, b) => (b.converted ?? -Infinity) - (a.converted ?? -Infinity)),
    [view.net, main, book, today],
  );

  const backup = backupStatus(settings.lastBackupAt, today, (txs ?? []).length);

  const { accountMap, categoryMap } = maps(accounts, categories);
  const recent = (txs ?? []).filter((x) => x.date <= today).slice(0, 8);

  if (!loading && (accounts?.length ?? 0) === 0) {
    return (
      <Screen tabs>
        <EmptyState
          title={t('home.welcomeTitle')}
          body={t('home.welcomeBody')}
          action={<Button label={t('home.createAccount')} onPress={() => router.push('/account/new')} />}
        />
      </Screen>
    );
  }

  return (
    <Screen tabs fab>
      <Card style={{ backgroundColor: theme.hero, borderColor: theme.hero }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt variant="caption" style={{ color: theme.onHero, opacity: 0.85 }}>{t('home.netWorth')}</Txt>
          <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={settings.hideAmounts ? t('home.showAmounts') : t('home.hideAmounts')}
            onPress={() => void update('hideAmounts', !settings.hideAmounts)}
            hitSlop={8}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.onHero} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
              <Circle cx={12} cy={12} r={3} />
              {settings.hideAmounts ? <Path d="M3 3l18 18" /> : null}
            </Svg>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('conv.title')}
            onPress={() => router.push('/converter')}
            hitSlop={8}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.onHero} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
            </Svg>
          </Pressable>
          </View>
        </View>
        <Txt style={{ color: theme.onHero, fontSize: 38, lineHeight: 46, fontWeight: '800', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>
          {money(view.net.total, main)}
        </Txt>
        <Txt variant="caption" style={{ color: theme.gold }}>{t('home.inCurrency', { currency: main })}</Txt>
      </Card>

      {view.net.missing.length > 0 ? (
        <Banner
          text={t('home.missingRates', { currencies: view.net.missing.join(', ') })}
          action={
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <Button label={t('home.fetchRates')} onPress={fetchRates} loading={fetching} style={{ flex: 1 }} />
              <Button label={t('home.addRate')} variant="secondary" onPress={() => router.push('/rates')} style={{ flex: 1 }} />
            </View>
          }
        />
      ) : null}

      {backup.remind ? (
        <Banner
          text={backup.kind === 'never' ? t('home.backupNever') : t('home.backupOld', { n: backup.days })}
          action={<Button label={t('home.backupNow')} variant="secondary" onPress={() => router.push('/backup')} />}
        />
      ) : null}

      {shares.length > 1 ? (
        <View>
          <CurrencyBreakdown items={shares} main={main} expanded={showCurrencies} onToggle={() => setShowCurrencies((v) => !v)} />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <Card style={{ flex: 1, paddingVertical: 8, gap: 0 }}>
          <Txt variant="caption" color="textSecondary">{t('home.income')} · {t('home.thisMonth').toLowerCase()}</Txt>
          <Txt style={{ color: theme.positive, fontWeight: '700', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>{money(view.month.income, main)}</Txt>
        </Card>
        <Card style={{ flex: 1, paddingVertical: 8, gap: 0 }}>
          <Txt variant="caption" color="textSecondary">{t('home.expenses')} · {t('home.thisMonth').toLowerCase()}</Txt>
          <Txt style={{ color: theme.negative, fontWeight: '700', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>{money(view.month.expense, main)}</Txt>
        </Card>
      </View>

      <Section
        title={t('home.recent')}
        action={
          <Pressable accessibilityRole="button" onPress={() => router.push('/operations')}>
            <Text style={{ color: theme.accent, fontWeight: '600' }}>{t('home.seeAll')}</Text>
          </Pressable>
        }>
        <Card style={{ paddingVertical: Spacing.one }}>
          {recent.length === 0 ? <EmptyState title={t('common.empty')} /> : recent.map((tx, i) => (
            <View key={tx.id}>
              {i > 0 ? <Divider /> : null}
              <TxRow masked tx={tx} accounts={accountMap} categories={categoryMap} book={book} />
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
