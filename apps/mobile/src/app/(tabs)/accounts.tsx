import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';
import { View } from 'react-native';

import { IconBadge } from '@/components/pickers';
import { Button, Card, Divider, EmptyState, Row, Screen, ScreenHeader, Section, Txt } from '@/components/ui';
import { useAccounts, useStatTxs } from '@/db/hooks';
import { computeBalances } from '@/engine/balances';
import { todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

export default function Accounts() {
  const { t, money } = useApp();
  const { data } = useAccounts(true);
  const { txs } = useStatTxs();
  useSQLiteContext();
  const balances = useMemo(() => computeBalances(data ?? [], txs ?? [], todayISO()), [data, txs]);
  const active = (data ?? []).filter((a) => !a.archived);
  const archived = (data ?? []).filter((a) => a.archived);

  const list = (items: typeof active) => (
    <Card style={{ paddingVertical: 4 }}>
      {items.map((a, i) => (
        <View key={a.id}>
          {i > 0 ? <Divider /> : null}
          <Row
            title={a.name}
            subtitle={`${t(`account.type.${a.type}`)} · ${a.currency}`}
            left={<IconBadge icon={a.icon} color={a.color} />}
            right={
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Txt variant="amount">{money(balances.get(a.id) ?? 0, a.currency)}</Txt>
                <Txt variant="caption" color="accent" onPress={() => router.push(`/account/${a.id}`)}>{t('common.edit')}</Txt>
              </View>
            }
            onPress={() => router.push({ pathname: '/operations', params: { accountId: a.id } })}
          />
        </View>
      ))}
    </Card>
  );

  return (
    <Screen tabs>
      <ScreenHeader title={t('tab.accounts')} right={<Button label="＋" onPress={() => router.push('/account/new')} style={{ minHeight: 40, paddingHorizontal: 18 }} />} />
      {active.length === 0 ? (
        <EmptyState title={t('home.welcomeTitle')} body={t('home.welcomeBody')} action={<Button label={t('home.createAccount')} onPress={() => router.push('/account/new')} />} />
      ) : (
        list(active)
      )}
      {archived.length ? <Section title={t('account.archived')}>{list(archived)}</Section> : null}
    </Screen>
  );
}
