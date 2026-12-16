import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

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
