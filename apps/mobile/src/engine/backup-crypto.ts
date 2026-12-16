import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

/**
 * Encrypted backup envelope: AES-256-GCM, key derived from the user's passphrase with
 * PBKDF2-HMAC-SHA256. Everything is local; nothing is ever uploaded.
 */
export type BackupEnvelope = {
  app: 'idhrimeniw';
  v: 1;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  nonce: string;
  data: string;
};

const ITERATIONS = 310_000;

const toB64 = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function encryptBackup(plaintext: string, passphrase: string, random: (n: number) => Uint8Array): string {
  if (passphrase.length < 8) throw new Error('Passphrase too short');
  const salt = random(16);
  const nonce = random(12);
  const key = pbkdf2(sha256, new TextEncoder().encode(passphrase), salt, { c: ITERATIONS, dkLen: 32 });
  const data = gcm(key, nonce).encrypt(new TextEncoder().encode(plaintext));
  const env: BackupEnvelope = {
    app: 'idhrimeniw',
    v: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: toB64(salt) },
    nonce: toB64(nonce),
    data: toB64(data),
  };
  return JSON.stringify(env);
}

/** Throws if the passphrase is wrong or the file was altered (GCM authentication). */
export function decryptBackup(file: string, passphrase: string): string {
  const env = JSON.parse(file) as BackupEnvelope;
  if (env.app !== 'idhrimeniw' || env.v !== 1) throw new Error('Unsupported backup file');
  const key = pbkdf2(sha256, new TextEncoder().encode(passphrase), fromB64(env.kdf.salt), {
    c: env.kdf.iterations,
    dkLen: 32,
  });
  const plain = gcm(key, fromB64(env.nonce)).decrypt(fromB64(env.data));
  return new TextDecoder().decode(plain);
}
