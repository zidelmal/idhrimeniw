import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { IconBadge } from '@/components/pickers';
import { Button, Card, EmptyState, Screen, ScreenHeader, Section, Txt } from '@/components/ui';
import { useAccounts, useRateBook, useStatTxs } from '@/db/hooks';
import type { Account } from '@/db/types';
import { groupByCurrency } from '@/engine/account-order';
import { computeBalances } from '@/engine/balances';
import { monthRange, summarize } from '@/engine/stats';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

export default function Accounts() {
  const { t, amount: money, settings } = useApp();
  const theme = useTheme();
  const main = settings.mainCurrency;
  const { data } = useAccounts(true);
  const { txs, statTxs } = useStatTxs();
  const book = useRateBook();
  const today = todayISO();
  const balances = useMemo(() => computeBalances(data ?? [], txs ?? [], today), [data, txs, today]);
  const month = useMemo(() => {
    const range = monthRange(currentMonth());
    const out = new Map<string, { income: number; expense: number }>();
    for (const a of data ?? []) out.set(a.id, summarize(statTxs.filter((x) => x.accountId === a.id), range, a.currency, book));
    return out;
  }, [data, statTxs, book]);
  const active = (data ?? []).filter((a) => !a.archived);
  const archived = (data ?? []).filter((a) => a.archived);

  const total = (group: Account[]) => money(group.reduce((sum, a) => sum + (balances.get(a.id) ?? 0), 0), group[0].currency);

  const card = (a: Account) => {
    const balance = balances.get(a.id) ?? 0;
    const m = month.get(a.id);
    const equivalent = a.currency === main ? null : book.convert(balance, a.currency, main, today);
    return (
      <Card key={a.id} style={{ gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('acc.open')} ${a.name}`} onPress={() => router.push(`/account-detail/${a.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconBadge icon={a.icon} color={a.color} />
          <View style={{ flex: 1 }}>
            <Txt style={{ fontWeight: '600' }} numberOfLines={1}>{a.name}</Txt>
            <Txt variant="caption" color="textSecondary">{t(`account.type.${a.type}`)} · {a.currency}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Txt variant="amount">{money(balance, a.currency)}</Txt>
            {equivalent !== null ? <Txt variant="caption" color="textSecondary">{`≈ ${money(equivalent, main)}`}</Txt> : null}
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Txt variant="caption" style={{ color: theme.negative, fontWeight: '600' }}>{`-${money(m?.expense ?? 0, a.currency)}`}</Txt>
            <Txt variant="caption" style={{ color: theme.positive, fontWeight: '600' }}>{`+${money(m?.income ?? 0, a.currency)}`}</Txt>
            <Txt variant="caption" color="textSecondary">{t('acc.thisMonth')}</Txt>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('acc.edit')} ${a.name}`}
            onPress={() => router.push(`/account/${a.id}`)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: theme.accent }}>
            <Txt variant="caption" style={{ color: theme.accent, fontWeight: '700' }}>✎  {t('acc.edit')}</Txt>
          </Pressable>
        </View>
      </Card>
    );
  };

  return (
    <Screen tabs fab={active.length > 0 ? 'account' : false}>
      <ScreenHeader title={t('tab.accounts')} />
      {active.length === 0 ? (
        <EmptyState title={t('home.welcomeTitle')} body={t('home.welcomeBody')} action={<Button label={t('home.createAccount')} onPress={() => router.push('/account/new')} />} />
      ) : (
        <ByCurrency accounts={active} card={card} total={total} />
      )}
      {archived.length ? <Section title={t('account.archived')}><ByCurrency accounts={archived} card={card} total={total} /></Section> : null}
    </Screen>
  );
}

/** Accounts (already sorted) with a small currency heading above each group, when there is more than one. */
function ByCurrency({ accounts, card, total }: { accounts: Account[]; card: (a: Account) => React.ReactNode; total: (group: Account[]) => string }) {
  const groups = groupByCurrency(accounts);
  if (groups.length < 2) return <>{accounts.map(card)}</>;
  return (
    <>
      {groups.map((g) => (
        <View key={g.currency} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 }}>
            <Txt variant="caption" color="textSecondary" style={{ fontWeight: '700', letterSpacing: 1 }}>{g.currency}</Txt>
            <Txt variant="caption" color="textSecondary" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{total(g.accounts)}</Txt>
          </View>
          {g.accounts.map(card)}
        </View>
      ))}
    </>
  );
}
