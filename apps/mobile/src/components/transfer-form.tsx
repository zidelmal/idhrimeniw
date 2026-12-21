import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { goBack } from '@/lib/nav';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { AccountPicker, AmountField, DateField, FormActions } from '@/components/pickers';
import { Banner, Button, Field, Screen, Txt } from '@/components/ui';
import { useAccounts } from '@/db/hooks';
import { addTransfer, deleteTransaction, getTransfer, restoreTransactions, updateTransfer } from '@/db/repo';
import { convertMinor, effectiveRate } from '@/engine/fx';
import { parseAmount, toDecimalString } from '@/engine/money';
import { fetchRate } from '@/lib/rate-fetch';
import { confirm, showError } from '@/lib/errors';
import { showToast } from '@/lib/toast';
import { isValidISODate, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

const fmtRate = (r: number) => String(Number(r.toPrecision(8)));

/** Values shared with the expense/income form so switching kind keeps what was typed. */
export type FormCarry = { accountId: string | null; amount: string; date: string; note: string };

/**
 * Transfer form. Used by the edit route and, for new operations, embedded in the operation screen
 * (under `header`, the kind selector) so switching Expense/Income/Transfer never leaves the screen.
 */
export function TransferForm({ id, header, initial, onCarry }: { id: string; header?: ReactNode; initial?: FormCarry; onCarry?: (c: FormCarry) => void }) {
  const db = useSQLiteContext();
  const { t } = useApp();
  const isNew = id === 'new';
  const { data: accounts } = useAccounts();
  const all = useMemo(() => accounts ?? [], [accounts]);

  const [pickedFrom, setFromId] = useState<string | null>(initial?.accountId ?? null);
  const [pickedTo, setToId] = useState<string | null>(null);
  const [sent, setSent] = useState(initial?.amount ?? '');
  const [rate, setRate] = useState('');
  const [received, setReceived] = useState('');
  const [fee, setFee] = useState('');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew) return;
    void getTransfer(db, id).then((tr) => {
      if (!tr) return goBack();
      setFromId(tr.from.accountId);
      setToId(tr.to.accountId);
      setSent(toDecimalString(-tr.from.amount, tr.from.currency));
      setReceived(toDecimalString(tr.to.amount, tr.to.currency));
      setRate(tr.from.currency === tr.to.currency ? '' : fmtRate(tr.rate));
      setFee(tr.fee ? toDecimalString(-tr.fee.amount, tr.fee.currency) : '');
      setDate(tr.from.date);
      setNote(tr.from.note);
      setLoaded(true);
    });
  }, [db, id, isNew]);

  const carryFrom = pickedFrom;
  useEffect(() => {
    if (isNew) onCarry?.({ accountId: carryFrom, amount: sent, date, note });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carryFrom, sent, date, note]);

  if (!loaded) return null;
  const fromId = pickedFrom ?? all[0]?.id ?? null;
  const toId = pickedTo && pickedTo !== fromId ? pickedTo : (all.find((a) => a.id !== fromId)?.id ?? null);
  const from = all.find((a) => a.id === fromId);
  const to = all.find((a) => a.id === toId);
  const cross = !!from && !!to && from.currency !== to.currency;
  const sentMinor = from ? parseAmount(sent, from.currency) : null;

  // Sent / rate / received are linked: editing one recomputes the others.
  const onSent = (v: string) => {
    setSent(v);
    if (!from || !to) return;
    const s = parseAmount(v, from.currency);
    const r = Number(rate.replace(',', '.'));
    if (cross && s && r > 0) setReceived(toDecimalString(convertMinor(s, from.currency, to.currency, r), to.currency));
    else if (!cross) setReceived(v);
  };
  const onRate = (v: string) => {
    setRate(v);
    const r = Number(v.replace(',', '.'));
    if (from && to && sentMinor && r > 0) setReceived(toDecimalString(convertMinor(sentMinor, from.currency, to.currency, r), to.currency));
  };
  const onReceived = (v: string) => {
    setReceived(v);
    if (!from || !to || !sentMinor) return;
    const rec = parseAmount(v, to.currency);
    if (rec && rec > 0 && sentMinor > 0) setRate(fmtRate(effectiveRate(sentMinor, from.currency, rec, to.currency)));
  };

  const suggest = async () => {
    if (!from || !to) return;
    setFetching(true);
    const r = await fetchRate(from.currency, to.currency);
    setFetching(false);
    if (r === null) return showError(t('tr.suggest'), new Error(t('tr.suggestFail')));
    onRate(fmtRate(r));
  };

  const save = async () => {
    setError(null);
    if (!from || !to || from.id === to.id) return setError(t('tr.differentAccounts'));
    const out = parseAmount(sent, from.currency);
    if (out === null || out <= 0) return setError(t('op.amountInvalid'));
    const inn = cross ? parseAmount(received, to.currency) : out;
    if (inn === null || inn <= 0) return setError(t('tr.rateRequired'));
    const feeMinor = fee.trim() ? parseAmount(fee, from.currency) : 0;
    if (feeMinor === null || feeMinor < 0) return setError(t('op.amountInvalid'));
    if (!isValidISODate(date)) return setError(t('op.dateInvalid'));
    setSaving(true);
    try {
      const input = { fromAccountId: from.id, toAccountId: to.id, amountOut: out, amountIn: inn, fee: feeMinor, date, note };
      if (isNew) await addTransfer(db, input);
      else await updateTransfer(db, id, input);
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirm(t('op.confirmDelete'), t('common.delete'), t('common.cancel')))) return;
    const tr = await getTransfer(db, id);
    const removed = tr ? await deleteTransaction(db, tr.from.id) : [];
    goBack();
    if (removed.length) showToast(t('toast.deleted'), { actionLabel: t('toast.undo'), onAction: () => restoreTransactions(db, removed) });
  };

  if (all.length < 2) {
    return (
      <Screen style={{ paddingTop: 16 }}>
        <Stack.Screen options={{ title: t('tr.new') }} />
        {header}
        <Banner text={t('tr.needTwo')} action={<Button label={t('account.new')} onPress={() => router.replace('/account/new')} />} />
      </Screen>
    );
  }

  const r = Number(rate.replace(',', '.'));
  return (
    <Screen style={{ paddingTop: 16 }}>
      <Stack.Screen options={{ title: isNew ? t('tr.new') : t('tr.edit') }} />
      {header}
      <AccountPicker accounts={all} value={fromId} onChange={(i) => { setFromId(i); }} label={t('tr.from')} />
      <AccountPicker accounts={all.filter((a) => a.id !== fromId)} value={toId} onChange={setToId} label={t('tr.to')} />
      <AmountField currency={from?.currency} label={`${t('tr.sent')}${from ? ` (${from.currency})` : ''}`} value={sent} onChangeText={onSent} keyboardType="decimal-pad" placeholder="0" error={error} style={{ fontSize: 24, fontWeight: '700' }} />
      {cross && from && to ? (
        <>
          <Field label={`${t('tr.rate')} *`} value={rate} onChangeText={onRate} keyboardType="decimal-pad" placeholder="1.0850" hint={r > 0 ? t('tr.rateHint', { from: from.currency, rate: fmtRate(r), to: to.currency }) : t('tr.rateRequired')} />
          <AmountField currency={to.currency} label={`${t('tr.received')} (${to.currency}) *`} value={received} onChangeText={onReceived} keyboardType="decimal-pad" placeholder="0" style={{ fontSize: 24, fontWeight: '700' }} />
          <Button label={fetching ? t('tr.suggesting') : t('tr.suggest')} variant="secondary" onPress={suggest} loading={fetching} />
        </>
      ) : (
        <Txt variant="caption" color="textSecondary">{t('tr.sameCurrency')}</Txt>
      )}
      <AmountField currency={from?.currency} label={`${t('op.fee')}${from ? ` (${from.currency})` : ''}`} value={fee} onChangeText={setFee} keyboardType="decimal-pad" placeholder={t('common.optional')} hint={t('tr.feeHint')} />
      <DateField label={t('common.date')} value={date} onChange={setDate} />
      <Field label={t('common.note')} value={note} onChangeText={setNote} placeholder={t('common.optional')} />
      <FormActions onSave={save} saving={saving} onCancel={() => goBack()} onDelete={isNew ? undefined : remove} />
    </Screen>
  );
}
