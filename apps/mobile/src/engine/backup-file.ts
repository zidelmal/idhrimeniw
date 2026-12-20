/** Folder, created next to wherever the user chooses, that holds the app's backups. */
export const BACKUP_FOLDER = 'IdhrimenIw';
export const BACKUP_EXTENSION = '.idhbak';

/**
 * `idhrimeniw-2026-12-20.idhbak`; when that name is taken (a second backup the same day) a counter is added
 * (`-2`, `-3`…) so an earlier backup is never overwritten. `date` is the local day as YYYY-MM-DD.
 */
export function backupFileName(date: string, existing: readonly string[] = []): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  const base = `idhrimeniw-${date}`;
  let name = `${base}${BACKUP_EXTENSION}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}${BACKUP_EXTENSION}`;
  return name;
}
