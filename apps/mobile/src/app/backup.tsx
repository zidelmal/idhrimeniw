import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { Banner, Button, Card, Field, Screen, Txt } from '@/components/ui';
import { exportAll, importAll, type BackupData } from '@/db/repo';
import { decryptBackup, encryptBackup } from '@/engine/backup-crypto';
import { confirm, showError } from '@/lib/errors';
import { todayISO } from '@/lib/dates';
import { forgetBackupFolder, pickTextFile, randomBytes, saveBackupFile, shareTextFile } from '@/lib/files';
import { backupFileName } from '@/engine/backup-file';
import { backupStatus } from '@/engine/backup-status';
import { backupLabel } from '@/lib/backup-label';
import { useApp } from '@/providers/app-provider';

export default function Backup() {
  const db = useSQLiteContext();
  const { t, settings, update } = useApp();
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Key derivation is CPU-heavy: yield once so the "working" state can paint first.
  const run = async (fn: () => Promise<void>) => {
    setMsg(null); setError(null);
    if (pass.length < 8) return setError(t('bk.short'));
    setBusy(true);
    await new Promise((r) => setTimeout(r, 50));
    try {
      await fn();
    } catch (e) {
      showError(t('common.error'), e);
    } finally {
      setBusy(false);
    }
  };

  const encrypted = async () => encryptBackup(JSON.stringify(await exportAll(db)), pass, randomBytes);

  const doExport = () =>
    run(async () => {
      const saved = await saveBackupFile(await encrypted(), todayISO());
      if (saved) {
        await update('lastBackupAt', todayISO());
        setMsg(t('bk.savedTo', { name: saved.name, folder: saved.folder }));
      }
    });

  const doShare = () =>
    run(async () => {
      await shareTextFile(backupFileName(todayISO()), await encrypted(), 'application/json');
      await update('lastBackupAt', todayISO());
      setMsg(t('bk.done'));
    });

  const changeFolder = async () => {
    await forgetBackupFolder();
    setMsg(t('bk.folderReset'));
    setError(null);
  };

  const doRestore = () =>
    run(async () => {
      const text = await pickTextFile();
      if (text === null) return;
      let data: BackupData;
      try {
        data = JSON.parse(decryptBackup(text, pass)) as BackupData;
      } catch {
        setError(t('bk.wrongPass'));
        return;
      }
      if (!(await confirm(t('bk.restoreWarn'), t('bk.restore'), t('common.cancel')))) return;
      await importAll(db, data);
      // The restored data is exactly what that file holds: its date is the last backup of this data.
      await update('lastBackupAt', typeof data.exportedAt === 'string' ? data.exportedAt.slice(0, 10) : null);
      setMsg(t('bk.restored'));
    });

  return (
    <Screen style={{ paddingTop: 12 }}>
      <Stack.Screen options={{ title: t('bk.title') }} />
      <Txt color="textSecondary">{t('bk.intro')}</Txt>
      <Txt style={{ fontWeight: '600' }}>{backupLabel(backupStatus(settings.lastBackupAt, todayISO(), 0), t)}</Txt>
      <Card>
        <Field label={t('bk.passphrase')} value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false} error={error} />
        <Button label={busy ? t('bk.working') : t('bk.export')} onPress={doExport} loading={busy} />
        <Button label={t('bk.share')} variant="secondary" onPress={doShare} disabled={busy} />
        <Button label={t('bk.restore')} variant="secondary" onPress={doRestore} disabled={busy} />
      </Card>
      <Txt variant="caption" color="textSecondary">{t('bk.folderHint')}</Txt>
      <Button label={t('bk.changeFolder')} variant="ghost" onPress={changeFolder} disabled={busy} />
      {msg ? <Banner text={msg} /> : null}
    </Screen>
  );
}
