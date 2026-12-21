import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { goBack } from '@/lib/nav';
import { useEffect, useState } from 'react';

import { AccountPicker, AmountField, CategoryPicker, DateField, FormActions } from '@/components/pickers';
import { TransferForm } from '@/components/transfer-form';
import { Field, Screen, Segmented } from '@/components/ui';
import { useAccounts, useCategories } from '@/db/hooks';
import { addTransaction, deleteTransaction, getTransaction, restoreTransactions, updateTransaction } from '@/db/repo';
import { parseAmount, toDecimalString } from '@/engine/money';
import { confirm, showError } from '@/lib/errors';
import { showToast } from '@/lib/toast';
import { isValidISODate, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

export default function TransactionForm() {
  const db = useSQLiteContext();
  const { t } = useApp();
  const { id, accountId: presetAccount, kind: presetKind } = useLocalSearchParams<{ id: string; accountId?: string; kind?: string }>();
  const isNew = id === 'new';
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();

  const [kind, setKind] = useState<'expense' | 'income' | 'transfer'>(presetKind === 'income' ? 'income' : presetKind === 'transfer' ? 'transfer' : 'expense');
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

  // One screen for all three kinds: switching keeps the amount, account, date and note.
  const selector = (
    <Segmented<'expense' | 'income' | 'transfer'>
      value={kind}
      onChange={(k) => {
        setKind(k);
        if (k !== 'transfer') setCategoryId(null);
      }}
      options={[
        { value: 'expense', label: t('op.expense') },
        { value: 'income', label: t('op.income') },
        // An existing operation can't change into a transfer.
        ...(isNew ? [{ value: 'transfer' as const, label: t('op.transfer') }] : []),
      ]}
    />
  );
  if (kind === 'transfer') {
    return (
      <TransferForm
        id="new"
        header={selector}
        initial={{ accountId: pickedAccount, amount, date, note }}
        onCarry={(c) => { setAccountId(c.accountId); setAmount(c.amount); setDate(c.date); setNote(c.note); }}
      />
    );
  }

  const save = async () => {
    setError(null);
    if (!account) return setError(t('op.noAccount'));
    const minor = parseAmount(amount, account.currency);
    if (minor === null || minor <= 0) return setError(t('op.amountInvalid'));
    if (!isValidISODate(date)) return setError(t('op.dateInvalid'));
    setSaving(true);
    try {
      const input = { accountId: account.id, categoryId, kind: kind as 'expense' | 'income', amount: minor, date, note };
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
    if (await confirm(t('op.confirmDelete'), t('common.delete'), t('common.cancel'))) {
      const removed = await deleteTransaction(db, id);
      goBack();
      showToast(t('toast.deleted'), { actionLabel: t('toast.undo'), onAction: () => restoreTransactions(db, removed) });
    }
  };

  return (
    <Screen style={{ paddingTop: 16 }}>
      <Stack.Screen options={{ title: isNew ? t('op.new') : t('op.edit') }} />
      {selector}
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
      <CategoryPicker categories={(categories ?? []).filter((c) => c.kind === kind)} value={categoryId} onChange={setCategoryId} label={t('op.category')} createKind={kind} />
      <DateField label={t('common.date')} value={date} onChange={setDate} />
      <Field label={t('common.note')} value={note} onChangeText={setNote} placeholder={t('common.optional')} />
      <FormActions onSave={save} saving={saving} onCancel={() => goBack()} onDelete={isNew ? undefined : remove} />
    </Screen>
  );
}
