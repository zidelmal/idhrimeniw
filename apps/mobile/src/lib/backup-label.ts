import type { BackupStatus } from '@/engine/backup-status';
import type { TranslationKey } from '@/i18n';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** "Last backup: yesterday", or "No backup yet". */
export function backupLabel(status: BackupStatus, t: T): string {
  if (status.kind === 'never') return t('bk.never');
  const when = status.days === 0 ? t('bk.today') : status.days === 1 ? t('bk.yesterday') : t('bk.daysAgo', { n: status.days });
  return t('bk.last', { when });
}
