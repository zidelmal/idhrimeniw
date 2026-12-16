import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { goBack } from '@/lib/nav';
import { useEffect, useState } from 'react';

import { ColorPicker, CurrencyPicker, EmojiPicker, FormActions } from '@/components/pickers';
import { Button, Chip, Field, Screen, Txt } from '@/components/ui';
import { View } from 'react-native';
import { countAccountOperations, createAccount, deleteAccount, listAccounts, listTransactions, setAccountArchived, updateAccount } from '@/db/repo';
import type { AccountType } from '@/db/types';
import { parseAmount, toDecimalString } from '@/engine/money';
import { confirm, showError } from '@/lib/errors';
import { useApp } from '@/providers/app-provider';

const TYPES: AccountType[] = ['checking', 'savings', 'cash', 'card', 'investment', 'other'];

export default function AccountForm() {
  const db = useSQLiteContext();
  const { t, settings } = useApp();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [currency, setCurrency] = useState(settings.mainCurrency);
  const [opening, setOpening] = useState('');
  const [icon, setIcon] = useState('🏦');
  const [color, setColor] = useState('#157A44');
  const [archived, setArchived] = useState(false);
  const [locked, setLocked] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; amount?: string }>({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew) return;
    void (async () => {
      const a = (await listAccounts(db, true)).find((x) => x.id === id);
      if (!a) return goBack();
      setName(a.name); setType(a.type); setCurrency(a.currency); setIcon(a.icon); setColor(a.color);
      setOpening(a.openingBalance ? toDecimalString(a.openingBalance, a.currency) : '');
      setArchived(a.archived);
      setLocked((await listTransactions(db, { accountId: id, limit: 1 })).length > 0);
      setLoaded(true);
    })();
  }, [db, id, isNew]);

  if (!loaded) return null;

  const save = async () => {
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = t('account.nameRequired');
    const ob = opening.trim() ? parseAmount(opening, currency) : 0;
    if (ob === null) errs.amount = t('account.amountInvalid');
    setErrors(errs);
    if (errs.name || errs.amount || ob === null) return;
    setSaving(true);
    try {
      const input = { name, type, currency, icon, color, openingBalance: ob };
      if (isNew) await createAccount(db, input);
      else await updateAccount(db, id, input);
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const count = await countAccountOperations(db, id);
    const message = count > 0 ? t('account.deleteWithOps', { count }) : t('common.confirmDelete');
    if (!(await confirm(message, t('common.delete'), t('common.cancel')))) return;
    try {
      await deleteAccount(db, id);
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  return (
    <Screen style={{ paddingTop: 16 }}>
      <Stack.Screen options={{ title: isNew ? t('account.new') : t('account.edit') }} />
      <Field label={t('common.name')} value={name} onChangeText={setName} error={errors.name} autoFocus={isNew} />
      <View style={{ gap: 8 }}>
        <Txt variant="caption" color="textSecondary">{t('account.type')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TYPES.map((x) => <Chip key={x} label={t(`account.type.${x}`)} selected={x === type} onPress={() => setType(x)} />)}
        </View>
      </View>
      <CurrencyPicker label={t('common.currency')} value={currency} onChange={setCurrency} disabled={locked} />
      {locked ? <Txt variant="caption" color="textSecondary">{t('account.currencyLocked')}</Txt> : null}
      <Field label={`${t('account.openingBalance')} (${currency})`} value={opening} onChangeText={setOpening} keyboardType="numbers-and-punctuation" placeholder="0" error={errors.amount} />
      <View style={{ gap: 8 }}>
        <Txt variant="caption" color="textSecondary">{t('cat.icon')}</Txt>
        <EmojiPicker value={icon} onChange={setIcon} />
        <ColorPicker value={color} onChange={setColor} />
      </View>
      <FormActions onSave={save} saving={saving} onCancel={() => goBack()} onDelete={isNew ? undefined : remove} />
      {!isNew ? (
        <Button
          label={archived ? t('account.unarchive') : t('account.archive')}
          variant="secondary"
          onPress={async () => { await setAccountArchived(db, id, !archived); goBack(); }}
        />
      ) : null}
    </Screen>
  );
}
