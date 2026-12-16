import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { goBack } from '@/lib/nav';
import { useEffect, useState } from 'react';

import { AccountPicker, AmountField, CategoryPicker, DateField, FormActions } from '@/components/pickers';
import { Field, Screen, Segmented } from '@/components/ui';
import { useAccounts, useCategories } from '@/db/hooks';
import { addTransaction, deleteTransaction, getTransaction, updateTransaction } from '@/db/repo';
import { parseAmount, toDecimalString } from '@/engine/money';
import { confirm, showError } from '@/lib/errors';
import { isValidISODate, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

export default function TransactionForm() {
  const db = useSQLiteContext();
  const { t } = useApp();
  const { id, accountId: presetAccount, kind: presetKind } = useLocalSearchParams<{ id: string; accountId?: string; kind?: string }>();
  const isNew = id === 'new';
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();

  const [kind, setKind] = useState<'expense' | 'income'>(presetKind === 'income' ? 'income' : 'expense');
  const [pickedAccount, setAccountId] = useState<string | null>(presetAccount ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew) return;
    void getTransaction(db, id).then((tx) => {
      if (!tx || tx.transferId) return goBack();
      setKind(tx.kind === 'income' ? 'income' : 'expense');
      setAccountId(tx.accountId);
      setCategoryId(tx.categoryId);
      setAmount(toDecimalString(Math.abs(tx.amount), tx.currency));
      setDate(tx.date);
      setNote(tx.note);
      setLoaded(true);
    });
  }, [db, id, isNew]);

  if (!loaded) return null;
  const all = accounts ?? [];
  const accountId = pickedAccount ?? all[0]?.id ?? null;
  const account = all.find((a) => a.id === accountId);

  const save = async () => {
    setError(null);
    if (!account) return setError(t('op.noAccount'));
    const minor = parseAmount(amount, account.currency);
    if (minor === null || minor <= 0) return setError(t('op.amountInvalid'));
    if (!isValidISODate(date)) return setError(t('op.dateInvalid'));
    setSaving(true);
    try {
      const input = { accountId: account.id, categoryId, kind, amount: minor, date, note };
      if (isNew) await addTransaction(db, input);
      else await updateTransaction(db, id, input);
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (await confirm(t('common.confirmDelete'), t('common.delete'), t('common.cancel'))) {
      await deleteTransaction(db, id);
      goBack();
    }
  };

  return (
    <Screen style={{ paddingTop: 16 }}>
      <Stack.Screen options={{ title: isNew ? t('op.new') : t('op.edit') }} />
      <Segmented<'expense' | 'income' | 'transfer'>
        value={kind}
        onChange={(k) => {
          if (k === 'transfer') return router.replace('/transfer/new');
          setKind(k);
          setCategoryId(null);
        }}
        options={[
          { value: 'expense', label: t('op.expense') },
          { value: 'income', label: t('op.income') },
          // Transfers need two accounts, and an existing operation can't change into one.
          ...(isNew && (accounts?.length ?? 0) > 1 ? [{ value: 'transfer' as const, label: t('op.transfer') }] : []),
        ]}
      />
      <AmountField
        currency={account?.currency}
        label={`${t('common.amount')}${account ? ` (${account.currency})` : ''}`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0"
        autoFocus={isNew}
        error={error}
        style={{ fontSize: 28, fontWeight: '700' }}
      />
      <AccountPicker accounts={all} value={accountId} onChange={setAccountId} label={t('op.account')} />
      <CategoryPicker categories={(categories ?? []).filter((c) => c.kind === kind)} value={categoryId} onChange={setCategoryId} label={t('op.category')} />
      <DateField label={t('common.date')} value={date} onChange={setDate} />
      <Field label={t('common.note')} value={note} onChangeText={setNote} placeholder={t('common.optional')} />
      <FormActions onSave={save} saving={saving} onCancel={() => goBack()} onDelete={isNew ? undefined : remove} />
    </Screen>
  );
}
