import { deserializeDatabaseAsync, useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { AccountPicker, AmountField, CurrencyPicker } from '@/components/pickers';
import { Banner, Button, Card, Chip, Screen, Section, Segmented, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccounts, useRateBook } from '@/db/hooks';
import type { AccountType } from '@/db/types';
import { accountNames, parseMyMoneyCsv, type ImportRow, type ParsedImport } from '@/engine/csv-import';
import { extractMmBackupDb, isZip, readMoneyManager } from '@/engine/money-manager';
import { todayISO } from '@/lib/dates';
import { showError } from '@/lib/errors';
import { pickBinaryFile } from '@/lib/files';
import { importOperations, type AccountPlan, type ImportReport } from '@/lib/import-operations';
import { useApp } from '@/providers/app-provider';

const TYPES: AccountType[] = ['cash', 'checking', 'savings', 'card', 'investment', 'other'];
type Draft = { mode: 'new' | 'existing'; existingId: string | null; currency: string; type: AccountType; currentBalance: string };

export default function ImportScreen() {
  const db = useSQLiteContext();
  const { t, settings } = useApp();
  const { data: accounts } = useAccounts();
  const book = useRateBook();
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);

  const names = useMemo(() => (parsed ? accountNames(parsed.rows) : []), [parsed]);
  const existing = accounts ?? [];

  const pick = async () => {
    try {
      const bytes = await pickBinaryFile();
      if (bytes === null) return;
      let p: ParsedImport;
      if (isZip(bytes)) {
        const source = await deserializeDatabaseAsync(extractMmBackupDb(bytes));
        try {
          const read = await readMoneyManager((sql) => source.getAllAsync<Record<string, unknown>>(sql));
          p = { rows: read.rows, ignored: 0, currencies: read.currencies };
        } finally {
          await source.closeAsync();
        }
      } else {
        p = parseMyMoneyCsv(new TextDecoder('utf-8').decode(bytes));
      }
      if (p.rows.length === 0) throw new Error(t('imp.readError'));
      const next: Record<string, Draft> = {};
      for (const name of accountNames(p.rows)) {
        // Each file comes from its own app: accounts are created fresh unless the user chooses to merge.
        next[name] = {
          mode: 'new',
          existingId: existing[0]?.id ?? null,
          currency: p.currencies?.[name] ?? settings.mainCurrency,
          type: /cash|esp[èe]ces|liquide/i.test(name) ? 'cash' : 'checking',
          currentBalance: '',
        };
      }
      setDrafts(next);
      setReport(null);
      setParsed(p);
    } catch (e) {
      showError(t('common.error'), e instanceof Error && (e.message.startsWith('Unrecognized') || /no such table|not a database|zip|inflate/i.test(e.message)) ? new Error(t('imp.readError')) : e);
    }
  };

  const patch = (name: string, d: Partial<Draft>) => setDrafts((s) => ({ ...s, [name]: { ...s[name], ...d } }));

  const run = async () => {
    if (!parsed) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const plans: AccountPlan[] = names.map((name) => {
        const d = drafts[name];
        const ex = d.mode === 'existing' ? existing.find((a) => a.id === d.existingId) : undefined;
        return { name, existingId: ex?.id ?? null, currency: ex?.currency ?? d.currency, type: d.type, currentBalance: d.mode === 'new' ? d.currentBalance : '' };
      });
      setReport(await importOperations(db, parsed.rows, plans, book, todayISO()));
      setParsed(null);
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setBusy(false);
    }
  };

  if (report) {
    return (
      <Screen style={{ paddingTop: 16 }}>
        <Card>
          <Txt variant="headline">{t('imp.done')}</Txt>
          <Txt>{t('imp.report', { imported: report.imported, transfers: report.transfers, duplicates: report.duplicates, accounts: report.newAccounts, categories: report.newCategories })}</Txt>
        </Card>
        {report.noRate > 0 ? <Banner text={t('imp.noRate', { count: report.noRate })} /> : null}
        <Button label={t('imp.again')} variant="secondary" onPress={() => setReport(null)} />
      </Screen>
    );
  }

  if (!parsed) {
    return (
      <Screen style={{ paddingTop: 16 }}>
        <Txt color="textSecondary">{t('imp.intro')}</Txt>
        <Button label={t('imp.pick')} onPress={pick} />
      </Screen>
    );
  }

  const count = (k: ImportRow['kind']) => parsed.rows.filter((r) => r.kind === k).length;
  const dates = parsed.rows.map((r) => r.date).sort();
  return (
    <Screen style={{ paddingTop: 16 }}>
      <Card>
        <Txt variant="headline">{t('imp.summary', { count: count('expense') + count('income'), transfers: count('transfer') })}</Txt>
        <Txt color="textSecondary">{t('imp.period', { from: dates[0], to: dates[dates.length - 1] })}</Txt>
      </Card>
      {parsed.ignored > 0 ? <Banner text={t('imp.ignored', { count: parsed.ignored })} /> : null}

      <Section title={t('imp.accounts')}>
        <Txt variant="caption" color="textSecondary">{t('imp.accountsHint')}</Txt>
        {names.map((name) => {
          const d = drafts[name];
          const n = parsed.rows.filter((r) => r.account === name || r.toAccount === name).length;
          return (
            <Card key={name}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt variant="headline">{name}</Txt>
                <Txt color="textSecondary">{n}</Txt>
              </View>
              {existing.length > 0 ? (
                <Segmented<'new' | 'existing'>
                  value={d.mode}
                  onChange={(m) => patch(name, { mode: m })}
                  options={[{ value: 'new', label: t('imp.new') }, { value: 'existing', label: t('imp.existing') }]}
                />
              ) : null}
              {d.mode === 'existing' ? (
                <AccountPicker accounts={existing} value={d.existingId} onChange={(id) => patch(name, { existingId: id })} label={t('op.account')} />
              ) : (
                <>
                  <CurrencyPicker label={t('common.currency')} value={d.currency} onChange={(c) => patch(name, { currency: c })} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                    {TYPES.map((ty) => (
                      <Chip key={ty} label={t(`account.type.${ty}`)} selected={d.type === ty} onPress={() => patch(name, { type: ty })} />
                    ))}
                  </View>
                  <AmountField label={t('imp.balance')} currency={d.currency} value={d.currentBalance} onChangeText={(v) => patch(name, { currentBalance: v })} keyboardType="decimal-pad" placeholder={t('common.optional')} hint={t('imp.balanceHint')} />
                </>
              )}
            </Card>
          );
        })}
      </Section>

      <Txt variant="caption" color="textSecondary">{t('imp.categories')}</Txt>
      <Button label={busy ? t('imp.working') : t('imp.run', { count: parsed.rows.length })} onPress={run} loading={busy} />
      <Button label={t('imp.again')} variant="secondary" onPress={pick} />
    </Screen>
  );
}
