import { router } from 'expo-router';
import { View } from 'react-native';

import { IconBadge, categoryLabel } from '@/components/pickers';
import { Row, Txt } from '@/components/ui';
import type { Account, Category, Transaction } from '@/db/types';
import type { RateBook } from '@/engine/fx';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

export function TxRow({ tx, accounts, categories, book, onOpen, masked = false }: { tx: Transaction; accounts: Map<string, Account>; categories: Map<string, Category>; book?: RateBook; /** Replaces the default navigation, e.g. to close a window first. */ onOpen?: (path: string) => void; /** Honour the "hide amounts" setting (home screen). */ masked?: boolean }) {
  const { t, money: plain, amount, settings } = useApp();
  const money = masked ? amount : plain;
  const theme = useTheme();
  const account = accounts.get(tx.accountId);
  const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined;
  const isTransfer = tx.kind === 'transfer_in' || tx.kind === 'transfer_out' || tx.kind === 'fee';

  const title =
    tx.kind === 'fee' ? t('common.fees') : isTransfer ? t('op.transfer') : cat ? categoryLabel(cat, t) : t('common.uncategorized');
  const parts = [account?.name, tx.date, tx.note].filter(Boolean);
  const color = tx.amount >= 0 ? theme.positive : theme.negative;

  // Operations in another currency also show what they were worth in the main one, at the rate of their date.
  const equivalent = book && tx.currency !== settings.mainCurrency ? book.convert(Math.abs(tx.amount), tx.currency, settings.mainCurrency, tx.date) : null;

  const left = isTransfer ? (
    <IconBadge icon={tx.kind === 'fee' ? '🧾' : '🔁'} color="#5856d6" />
  ) : (
    <IconBadge icon={cat?.icon ?? '❔'} iconType={cat?.iconType} color={cat?.color ?? '#8e8e93'} />
  );

  return (
    <Row
      title={title}
      subtitle={parts.join(' · ')}
      left={left}
      right={
        <View style={{ alignItems: 'flex-end' }}>
          <Txt variant="amount" style={{ color }}>{`${tx.amount > 0 ? '+' : ''}${money(tx.amount, tx.currency)}`}</Txt>
          {equivalent !== null ? <Txt variant="caption" color="textSecondary">{`≈ ${money(equivalent, settings.mainCurrency)}`}</Txt> : null}
        </View>
      }
      onPress={() => {
        const path = tx.transferId ? `/transfer/${tx.transferId}` : `/transaction/${tx.id}`;
        if (onOpen) onOpen(path);
        else router.push(path as never);
      }}
    />
  );
}

export function maps(accounts: Account[] | undefined, categories: Category[] | undefined) {
  return {
    accountMap: new Map((accounts ?? []).map((a) => [a.id, a])),
    categoryMap: new Map((categories ?? []).map((c) => [c.id, c])),
  };
}

