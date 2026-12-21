import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Switch, View } from 'react-native';

import { CurrencyPicker, categoryLabel } from '@/components/pickers';
import { Card, Divider, Row, Screen, ScreenHeader, Section, Segmented, Txt } from '@/components/ui';
import { eraseAll, listAccounts, listCategories, listTransactions } from '@/db/repo';
import { backupStatus } from '@/engine/backup-status';
import { toCsv } from '@/engine/csv';
import { cleanReminders } from '@/engine/reminders';
import { toDecimalString } from '@/engine/money';
import { backupLabel } from '@/lib/backup-label';
import { todayISO } from '@/lib/dates';
import { confirm, showError } from '@/lib/errors';
import { shareTextFile } from '@/lib/files';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

export default function Settings() {
  const db = useSQLiteContext();
  const { t, settings, update } = useApp();
  const theme = useTheme();

  const active = cleanReminders(settings.reminders).filter((r) => r.on);
  const reminderSummary = active.length ? active.map((r) => r.time).join(' · ') : t('rem.summaryOff');

  const toggleLock = async (on: boolean) => {
    if (on) {
      const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!ok) return showError(t('set.lock'), new Error(t('set.lockUnavailable')));
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: t('lock.reason') });
      if (!res.success) return;
    }
    await update('lockEnabled', on);
  };

  const exportCsv = async () => {
    try {
      const [txs, accounts, cats] = await Promise.all([listTransactions(db), listAccounts(db, true), listCategories(db, true)]);
      const acc = new Map(accounts.map((a) => [a.id, a]));
      const cat = new Map(cats.map((c) => [c.id, c]));
      const rows: (string | number | null)[][] = [['date', 'account', 'currency', 'type', 'category', 'amount', 'note', 'transfer_id']];
      for (const x of txs) {
        const c = x.categoryId ? cat.get(x.categoryId) : undefined;
        rows.push([x.date, acc.get(x.accountId)?.name ?? '', x.currency, x.kind, c ? categoryLabel(c, t) : '', toDecimalString(x.amount, x.currency), x.note, x.transferId]);
      }
      await shareTextFile('idhrimeniw-operations.csv', toCsv(rows), 'text/csv');
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  const erase = async () => {
    if (await confirm(t('set.eraseConfirm'), t('set.erase'), t('common.cancel'))) await eraseAll(db);
  };

  return (
    <Screen tabs>
      <ScreenHeader title={t('tab.settings')} />
      <Section title={t('set.general')}>
        <Card>
          <CurrencyPicker label={t('set.mainCurrency')} value={settings.mainCurrency} onChange={(c) => update('mainCurrency', c)} />
          <Txt variant="caption" color="textSecondary">{t('set.language')}</Txt>
          <Segmented
            value={settings.language}
            onChange={(v) => update('language', v)}
            options={[{ value: 'system', label: t('set.lang.system') }, { value: 'fr', label: 'Français' }, { value: 'en', label: 'English' }]}
          />
          <Txt variant="caption" color="textSecondary">{t('set.theme')}</Txt>
          <Segmented
            value={settings.theme}
            onChange={(v) => update('theme', v)}
            options={[{ value: 'system', label: t('set.theme.system') }, { value: 'light', label: t('set.theme.light') }, { value: 'dark', label: t('set.theme.dark') }]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Txt style={{ fontWeight: '500' }}>{t('set.lock')}</Txt>
              <Txt variant="caption" color="textSecondary">{t('set.lockHint')}</Txt>
            </View>
            <Switch value={settings.lockEnabled} onValueChange={toggleLock} trackColor={{ true: theme.accent }} />
          </View>
        </Card>
      </Section>

      <Section title={t('set.data')}>
        <Card style={{ paddingVertical: 4 }}>
          <Row title={t('cat.manage')} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/categories')} />
          <Divider />
          <Row title={t('conv.title')} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/converter')} />
          <Divider />
          <Row title={t('rem.row')} subtitle={reminderSummary} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/reminders')} />
          <Divider />
          <Row title={t('rates.title')} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/rates')} />
          <Divider />
          <Row title={t('set.backup')} subtitle={backupLabel(backupStatus(settings.lastBackupAt, todayISO(), 0), t)} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/backup')} />
          <Divider />
          {/* Import from other apps: switched off for now (the screen and its code are kept in app/import.tsx).
          <Row title={t('set.importCsv')} right={<Txt color="textSecondary">›</Txt>} onPress={() => router.push('/import')} />
          <Divider />
          */}
          <Row title={t('set.exportCsv')} right={<Txt color="textSecondary">›</Txt>} onPress={exportCsv} />
          <Divider />
          <Row title={t('set.erase')} right={<Txt color="negative">›</Txt>} onPress={erase} />
        </Card>
      </Section>

      <Section title={t('set.about')}>
        <Txt color="textSecondary">{t('set.aboutText')}</Txt>
      </Section>
    </Screen>
  );
}
