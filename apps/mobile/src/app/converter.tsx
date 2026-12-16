import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AmountField, CurrencyPicker } from '@/components/pickers';
import { Card, Divider, Screen, Section, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useRateBook } from '@/db/hooks';
import { convertTyped, crossRate, ratesDiffer, type RateOrigin } from '@/engine/converter';
import { parseAmount } from '@/engine/money';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/lib/dates';
import { useLiveRates } from '@/lib/use-live-rates';
import { useApp } from '@/providers/app-provider';

export default function Converter() {
  const { t, money, settings, update, locale } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const { data: accounts } = useAccounts(true);
  const book = useRateBook();
  const live = useLiveRates(main);

  const used = useMemo(() => [...new Set([main, ...(accounts ?? []).map((a) => a.currency)])], [main, accounts]);
  const foreign = used.find((c) => c !== main) ?? (main === 'USD' ? 'EUR' : 'USD');
  const from = settings.converterFrom ?? main;
  const to = settings.converterTo ?? foreign;
  const [amount, setAmount] = useState('');

  const setPair = (f: string, q: string) => {
    void update('converterFrom', f);
    void update('converterTo', q);
  };

  const rateFor = (f: string, q: string): { rate: number; origin: RateOrigin } | null => {
    const online = live.feed ? crossRate(live.feed, f, q) : null;
    if (online !== null) return { rate: online, origin: live.status === 'online' ? 'online' : 'cached' };
    const saved = book.get(f, q, todayISO());
    return saved !== null ? { rate: saved, origin: 'saved' } : null;
  };

  const fmtRate = (r: number) => new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(r);
  const minor = amount.trim() ? parseAmount(amount, from) : null;
  const main_ = rateFor(from, to);
  const result = main_ ? convertTyped(minor, from, to, main_.rate) : null;
  const mine = book.get(from, to, todayISO());
  const showMine = main_ !== null && main_.origin !== 'saved' && mine !== null && ratesDiffer(main_.rate, mine);

  const statusText =
    live.status === 'loading' && !live.feed
      ? t('conv.status.loading')
      : live.feed && live.status === 'online'
        ? t('conv.status.online', { date: live.feed.date })
        : live.feed
          ? t('conv.status.cached', { date: (live.fetchedAt ?? live.feed.date).slice(0, 10) })
          : t('conv.status.none');
  const dot = live.status === 'online' ? theme.positive : live.status === 'loading' ? theme.textSecondary : '#E0A030';

  return (
    <Screen style={{ paddingTop: 12 }}>
      <Stack.Screen options={{ title: t('conv.title') }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />
        <Txt variant="caption" color="textSecondary" style={{ flex: 1 }}>{statusText}</Txt>
        <Pressable accessibilityRole="button" onPress={() => void live.refresh()} disabled={live.status === 'loading'} hitSlop={10}>
          <Txt variant="caption" style={{ color: theme.accent, fontWeight: '600', opacity: live.status === 'loading' ? 0.4 : 1 }}>{t('conv.refresh')}</Txt>
        </Pressable>
      </View>

      <Card>
        <AmountField label={t('conv.amount')} currency={from} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="1" style={{ fontSize: 28, fontWeight: '700' }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two }}>
          <View style={{ flex: 1 }}><CurrencyPicker label={t('rates.base')} value={from} onChange={(c) => setPair(c, to)} /></View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('conv.swap')}
            onPress={() => setPair(to, from)}
            style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.backgroundElement }}>
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
            </Svg>
          </Pressable>
          <View style={{ flex: 1 }}><CurrencyPicker label={t('rates.quote')} value={to} onChange={(c) => setPair(from, c)} /></View>
        </View>
      </Card>

      <Card style={{ backgroundColor: theme.accent, borderColor: theme.accent }}>
        {result !== null && main_ ? (
          <>
            <Txt style={{ color: theme.onAccent, fontSize: 36, lineHeight: 44, fontWeight: '800', fontVariant: ['tabular-nums'] }} adjustsFontSizeToFit numberOfLines={1}>
              {money(result, to)}
            </Txt>
            <Txt variant="caption" style={{ color: theme.onAccent, opacity: 0.9 }}>{t('conv.perUnit', { from, rate: fmtRate(main_.rate), to })}</Txt>
            <Txt variant="caption" style={{ color: theme.onAccent, opacity: 0.9 }}>{t('conv.perUnit', { from: to, rate: fmtRate(1 / main_.rate), to: from })}</Txt>
            {main_.origin === 'saved' ? <Txt variant="caption" style={{ color: theme.onAccent, opacity: 0.9 }}>{t('conv.savedOnly')}</Txt> : null}
          </>
        ) : (
          <Txt style={{ color: theme.onAccent }}>{live.status === 'loading' ? t('conv.status.loading') : t('conv.noRate')}</Txt>
        )}
      </Card>

      {showMine && mine !== null ? (
        <Card>
          <Txt variant="caption">
            {t('conv.myRate', {
              from,
              rate: fmtRate(mine),
              to,
              amount: money(convertTyped(minor, from, to, mine) ?? 0, to),
            })}
          </Txt>
        </Card>
      ) : null}

      <Section title={t('conv.others')}>
        <Card style={{ paddingVertical: Spacing.one }}>
          {used
            .filter((c) => c !== from)
            .map((c, i) => {
              const r = rateFor(from, c);
              const v = r ? convertTyped(minor, from, c, r.rate) : null;
              return (
                <View key={c}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable accessibilityRole="button" onPress={() => setPair(from, c)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: Spacing.three }}>
                    <Txt style={{ fontWeight: '600', width: 48 }}>{c}</Txt>
                    <Txt variant="caption" color="textSecondary" style={{ flex: 1 }}>{r ? t('conv.perUnit', { from, rate: fmtRate(r.rate), to: c }) : t('conv.noRate')}</Txt>
                    <Txt variant="amount">{v !== null ? money(v, c) : '—'}</Txt>
                  </Pressable>
                </View>
              );
            })}
        </Card>
      </Section>

      <Txt variant="caption" color="textSecondary">{t('conv.disclaimer')}</Txt>
    </Screen>
  );
}
