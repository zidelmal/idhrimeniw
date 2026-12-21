/** Days after which a backup is considered old enough to remind about. */
export const STALE_AFTER_DAYS = 30;
/** Without any backup, only remind once there is something worth losing. */
export const MIN_OPERATIONS_TO_REMIND = 20;

export type BackupStatus =
  | { kind: 'never'; remind: boolean }
  | { kind: 'done'; days: number; remind: boolean };

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
};

/** `last` and `today` are ISO dates (a longer ISO timestamp works too). */
export function backupStatus(last: string | null, today: string, operations: number): BackupStatus {
  if (!last) return { kind: 'never', remind: operations >= MIN_OPERATIONS_TO_REMIND };
  const days = Math.max(0, dayNumber(today) - dayNumber(last));
  return { kind: 'done', days, remind: days >= STALE_AFTER_DAYS };
}
