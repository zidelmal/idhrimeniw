import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { CurrencyPicker, DateField } from '@/components/pickers';
import { Button, Card, Divider, Field, Row, Screen, Section, Txt } from '@/components/ui';
import { useRates } from '@/db/hooks';
import { useTheme } from '@/hooks/use-theme';
import { deleteRate, upsertRate } from '@/db/repo';
import { fetchRate } from '@/lib/rate-fetch';
import { refreshRates } from '@/lib/refresh-rates';
import { confirm, showError } from '@/lib/errors';
import { isValidISODate, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

export default function Rates() {
  const db = useSQLiteContext();
  const { t, settings, update, locale } = useApp();
  const theme = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState<string[]>([]);
  const { data } = useRates();
  const [base, setBase] = useState('USD');
  const [quote, setQuote] = useState(settings.mainCurrency === 'USD' ? 'EUR' : settings.mainCurrency);
  const [rate, setRate] = useState('');
  const [date, setDate] = useState(todayISO());
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setError(null);
    const r = Number(rate.replace(',', '.'));
    if (base === quote) return setError(t('rates.samePair'));
    if (!(r > 0) || !Number.isFinite(r)) return setError(t('rates.invalid'));
    if (!isValidISODate(date)) return setError(t('op.dateInvalid'));
    // Sanity check: warn when the rate contradicts the inverse pair already stored.
    const inverse = (data ?? []).find((x) => x.base === quote && x.quote === base);
    if (inverse && Math.abs(r * inverse.rate - 1) > 0.5) {
      const msg = t('rates.inconsistent', { quote, base, inverse: Number(inverse.rate.toPrecision(8)) });
      if (!(await confirm(msg, t('common.save'), t('common.cancel'), false))) return;
    }
    try {
      await upsertRate(db, { base, quote, rate: r, asOf: date, source: 'manual' });
      setRate('');
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  const refreshAll = async () => {
    setRefreshing(true);
    setReport([]);
    try {
      const r = await refreshRates(db, settings.mainCurrency);
      const lines: string[] = [];
      if (r.status === 'failed') lines.push(t('rates.online.failed'));
      else if (r.status === 'ok') lines.push(t('rates.online.result', { updated: r.updated }));
      else if (r.keptManual.length === 0) lines.push(t('rates.online.nothing', { currency: settings.mainCurrency }));
      if (r.keptManual.length) lines.push(t('rates.online.kept', { currencies: r.keptManual.join(', ') }));
      if (r.unavailable.length) lines.push(t('rates.online.unavailable', { currencies: r.unavailable.join(', ') }));
      setReport(lines);
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setRefreshing(false);
    }
  };

  const fetchOnline = async () => {
    if (base === quote) return setError(t('rates.samePair'));
    setFetching(true);
    const r = await fetchRate(base, quote);
    setFetching(false);
    if (r === null) return showError(t('rates.fetch'), new Error(t('tr.suggestFail')));
    setRate(String(Number(r.toPrecision(8))));
  };

  return (
    <Screen style={{ paddingTop: 12 }}>
      <Stack.Screen options={{ title: t('rates.title') }} />
      <Txt color="textSecondary">{t('rates.intro')}</Txt>
      <Button label={t('conv.title')} variant="secondary" onPress={() => router.push('/converter')} />
      <Card>
        <Txt variant="headline">{t('rates.online.title')}</Txt>
        <Txt variant="caption" color="textSecondary">
          {settings.ratesFetchedAt
            ? t('rates.online.last', { date: new Date(settings.ratesFetchedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) })
            : t('rates.online.never')}
        </Txt>
        <Button label={t('rates.online.refresh')} onPress={refreshAll} loading={refreshing} />
        {report.map((line) => (
          <Txt key={line} variant="caption">{line}</Txt>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Txt>{t('rates.online.auto')}</Txt>
            <Txt variant="caption" color="textSecondary">{t('rates.online.autoHint')}</Txt>
          </View>
          <Switch value={settings.autoRates} onValueChange={(v) => void update('autoRates', v)} trackColor={{ true: theme.accent }} />
        </View>
        <Txt variant="caption" color="textSecondary">{t('rates.online.disclaimer')}</Txt>
        <Txt variant="caption" color="textSecondary">{t('rates.online.sources')}</Txt>
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><CurrencyPicker label={t('rates.base')} value={base} onChange={setBase} /></View>
          <View style={{ flex: 1 }}><CurrencyPicker label={t('rates.quote')} value={quote} onChange={setQuote} /></View>
        </View>
        <Field label={`1 ${base} = … ${quote}`} value={rate} onChangeText={setRate} keyboardType="decimal-pad" error={error} />
        <DateField label={t('rates.asOf')} value={date} onChange={setDate} />
        <Button label={t('rates.add')} onPress={add} />
        <Button label={t('rates.fetch')} variant="secondary" onPress={fetchOnline} loading={fetching} />
      </Card>
      <Section title={t('rates.title')}>
        <Card style={{ paddingVertical: 4 }}>
          {(data ?? []).length === 0 ? <Txt color="textSecondary" style={{ padding: 12 }}>{t('common.empty')}</Txt> : null}
          {(data ?? []).map((r, i) => (
            <View key={`${r.base}${r.quote}${r.asOf}`}>
              {i > 0 ? <Divider /> : null}
              <Row
                title={`1 ${r.base} = ${Number(r.rate.toPrecision(8))} ${r.quote}`}
                subtitle={`${r.asOf} · ${t(`rates.source.${r.source}`)}`}
                right={<Txt color="negative">✕</Txt>}
                onPress={async () => {
                  if (await confirm(t('common.confirmDelete'), t('common.delete'), t('common.cancel'))) await deleteRate(db, r.base, r.quote, r.asOf);
                }}
              />
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
