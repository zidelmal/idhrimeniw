import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { BACKUP_FOLDER, backupFileName } from '@/engine/backup-file';

export const randomBytes = (n: number): Uint8Array => Crypto.getRandomBytes(n);

/** Saves a text file: system share sheet on mobile, a browser download on the web. */
export async function shareTextFile(name: string, content: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}

/** Lets the user pick a text file and returns its content (null if cancelled). */
export async function pickTextFile(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        f.text().then(resolve, () => resolve(null));
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  const res = await File.pickFileAsync({});
  if (res.canceled) return null;
  return await res.result.text();
}

/** Lets the user pick any file and returns its bytes (null if cancelled). */
export async function pickBinaryFile(): Promise<Uint8Array | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        f.arrayBuffer().then((b) => resolve(new Uint8Array(b)), () => resolve(null));
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  const res = await File.pickFileAsync({});
  if (res.canceled) return null;
  return new Uint8Array(await res.result.arrayBuffer());
}

const FOLDER_KEY = 'backupParentFolder';

export type SavedBackup = { name: string; folder: string };

/** The folder the user picked last time, if it can still be read. Kept out of the backup file on purpose. */
async function rememberedParent(): Promise<Directory | null> {
  try {
    const uri = await SecureStore.getItemAsync(FOLDER_KEY);
    if (!uri) return null;
    const dir = new Directory(uri);
    dir.list(); // throws when access was revoked or the folder is gone
    return dir;
  } catch {
    return null;
  }
}

/**
 * Writes the backup into a folder named "IdhrimenIw", created inside a location the user picks once (for example
 * Documents) and remembered afterwards. Each backup is dated and an earlier one is never overwritten.
 * Returns null if the user cancels the folder picker. On the web it downloads the file instead.
 */
export async function saveBackupFile(content: string, date: string): Promise<SavedBackup | null> {
  if (Platform.OS === 'web') {
    const name = backupFileName(date);
    await shareTextFile(name, content, 'application/json');
    return { name, folder: 'Downloads' };
  }
  let parent = await rememberedParent();
  if (!parent) {
    try {
      parent = await Directory.pickDirectoryAsync();
    } catch {
      return null; // cancelled
    }
    await SecureStore.setItemAsync(FOLDER_KEY, parent.uri);
  }
  const children = parent.list();
  const existing = children.find((c): c is Directory => c instanceof Directory && c.name === BACKUP_FOLDER);
  const folder = parent.name === BACKUP_FOLDER ? parent : (existing ?? parent.createDirectory(BACKUP_FOLDER));
  const taken = folder.list().filter((c): c is File => c instanceof File).map((f) => f.name);
  const name = backupFileName(date, taken);
  const file = folder.createFile(name, 'application/octet-stream');
  file.write(content);
  return { name, folder: `${parent.name === BACKUP_FOLDER ? '' : `${parent.name}/`}${BACKUP_FOLDER}` };
}

/** Forgets the remembered location so the next backup asks again. */
export async function forgetBackupFolder(): Promise<void> {
  await SecureStore.deleteItemAsync(FOLDER_KEY);
}
