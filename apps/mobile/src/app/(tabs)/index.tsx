import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { IconBadge } from '@/components/pickers';
import { maps, TxRow } from '@/components/tx-row';
import { Banner, Button, Card, Divider, EmptyState, Screen, Section, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useCategories, useRateBook, useStatTxs } from '@/db/hooks';
import { computeBalances, computeNetWorth } from '@/engine/balances';
import { monthRange, summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, todayISO } from '@/lib/dates';
import { showError } from '@/lib/errors';
import { refreshRates } from '@/lib/refresh-rates';
import { useApp } from '@/providers/app-provider';

export default function Home() {
  const { t, money, settings } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const { data: accounts, loading } = useAccounts();
  const { data: categories } = useCategories(true);
  const { txs, statTxs } = useStatTxs();
  const book = useRateBook();
  const today = todayISO();
  const db = useSQLiteContext();
  const [fetching, setFetching] = useState(false);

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

  const { accountMap, categoryMap } = maps(accounts, categories);
  const recent = (txs ?? []).filter((x) => x.date <= today).slice(0, 5);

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
    <Screen tabs>
      <Card style={{ backgroundColor: theme.accent, borderColor: theme.accent }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt variant="caption" style={{ color: theme.onAccent, opacity: 0.85 }}>{t('home.netWorth')}</Txt>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('conv.title')}
            onPress={() => router.push('/converter')}
            hitSlop={8}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.onAccent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
            </Svg>
          </Pressable>
        </View>
        <Txt style={{ color: theme.onAccent, fontSize: 38, lineHeight: 46, fontWeight: '800', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>
          {money(view.net.total, main)}
        </Txt>
        <Txt variant="caption" style={{ color: theme.onAccent, opacity: 0.85 }}>{t('home.inCurrency', { currency: main })}</Txt>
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

      <Button label={`＋ ${t('op.new')}`} onPress={() => router.push('/transaction/new')} />

      <Section title={t('home.thisMonth')}>
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <Card style={{ flex: 1 }}>
            <Txt variant="caption" color="textSecondary">{t('home.income')}</Txt>
            <Txt variant="amount" style={{ color: theme.positive }} adjustsFontSizeToFit numberOfLines={1}>{money(view.month.income, main)}</Txt>
          </Card>
          <Card style={{ flex: 1 }}>
            <Txt variant="caption" color="textSecondary">{t('home.expenses')}</Txt>
            <Txt variant="amount" style={{ color: theme.negative }} adjustsFontSizeToFit numberOfLines={1}>{money(view.month.expense, main)}</Txt>
          </Card>
        </View>
      </Section>

      <Section title={t('home.myAccounts')}>
        <Card style={{ paddingVertical: Spacing.one }}>
          {(accounts ?? []).map((a, i) => (
            <View key={a.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/operations', params: { accountId: a.id } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 10 }}>
                <IconBadge icon={a.icon} color={a.color} />
                <View style={{ flex: 1 }}>
                  <Txt style={{ fontWeight: '500' }} numberOfLines={1}>{a.name}</Txt>
                  <Txt variant="caption" color="textSecondary">{t(`account.type.${a.type}`)} · {a.currency}</Txt>
                </View>
                <Txt variant="amount">{money(view.balances.get(a.id) ?? 0, a.currency)}</Txt>
              </Pressable>
            </View>
          ))}
        </Card>
      </Section>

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
              <TxRow tx={tx} accounts={accountMap} categories={categoryMap} />
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
