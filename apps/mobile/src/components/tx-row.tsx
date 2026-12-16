import { router } from 'expo-router';


import { IconBadge, categoryLabel } from '@/components/pickers';
import { Row, Txt } from '@/components/ui';
import type { Account, Category, Transaction } from '@/db/types';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

export function TxRow({ tx, accounts, categories }: { tx: Transaction; accounts: Map<string, Account>; categories: Map<string, Category> }) {
  const { t, money } = useApp();
  const theme = useTheme();
  const account = accounts.get(tx.accountId);
  const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined;
  const isTransfer = tx.kind === 'transfer_in' || tx.kind === 'transfer_out' || tx.kind === 'fee';

  const title =
    tx.kind === 'fee' ? t('common.fees') : isTransfer ? t('op.transfer') : cat ? categoryLabel(cat, t) : t('common.uncategorized');
  const parts = [account?.name, tx.date, tx.note].filter(Boolean);
  const color = tx.amount >= 0 ? theme.positive : theme.negative;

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
      right={<Txt variant="amount" style={{ color }}>{`${tx.amount > 0 ? '+' : ''}${money(tx.amount, tx.currency)}`}</Txt>}
      onPress={() =>
        tx.transferId ? router.push(`/transfer/${tx.transferId}`) : router.push(`/transaction/${tx.id}`)
      }
    />
  );
}

export function maps(accounts: Account[] | undefined, categories: Category[] | undefined) {
  return {
    accountMap: new Map((accounts ?? []).map((a) => [a.id, a])),
    categoryMap: new Map((categories ?? []).map((c) => [c.id, c])),
  };
}

