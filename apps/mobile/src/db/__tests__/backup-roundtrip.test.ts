import type { SQLiteDatabase } from 'expo-sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { computeBalances } from '@/engine/balances';
import { decryptBackup, encryptBackup } from '@/engine/backup-crypto';

import { migrate } from '../schema';
import { adapter } from './sqlite-adapter';
import {
  addTransaction, addTransfer, createAccount, createCategory, eraseAll, exportAll, getSettings, importAll, listAccounts,
  listCategories, listFxRates, listTransactions, setSetting,
  type BackupData,
} from '../repo';

let n = 0;
vi.mock('expo-crypto', () => ({ randomUUID: () => `id-${++n}` }));

const random = (len: number) => Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) % 256);
let db: SQLiteDatabase;

const balances = async (d: SQLiteDatabase) => {
  const [accounts, txs] = await Promise.all([listAccounts(d, true), listTransactions(d)]);
  return Object.fromEntries(accounts.map((a) => [a.name, computeBalances(accounts, txs).get(a.id)]));
};

beforeEach(async () => {
  db = adapter();
  await migrate(db);
});

describe('backup file round trip', () => {
  it('encrypts, decrypts and restores the exact same data into a fresh database', async () => {
    const eur = await createAccount(db, { name: 'Main', type: 'checking', currency: 'EUR', icon: '🏦', color: '#000', openingBalance: 100000 });
    const qar = await createAccount(db, { name: 'Cash (QAR)', type: 'cash', currency: 'QAR', icon: '💵', color: '#000', openingBalance: 5000 });
    const pets = await createCategory(db, { name: 'Pets', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' });
    await addTransaction(db, { accountId: eur, categoryId: pets, kind: 'expense', amount: 2599, date: '2026-12-01', note: 'croquettes, "bio"' });
    await addTransfer(db, { fromAccountId: eur, toAccountId: qar, amountOut: 10000, amountIn: 39000, date: '2026-12-02', note: '' });
    await setSetting(db, 'mainCurrency', 'EUR');
    await setSetting(db, 'reminders', [{ id: 'a', time: '08:30', on: true }, { id: 'b', time: '20:30', on: false }]);

    const before = { balances: await balances(db), txs: (await listTransactions(db)).length, rates: await listFxRates(db) };
    const file = encryptBackup(JSON.stringify(await exportAll(db)), 'correct horse', random);

    // A brand-new phone: empty database.
    const fresh = adapter();
    await migrate(fresh);
    const data = JSON.parse(decryptBackup(file, 'correct horse')) as BackupData;
    await importAll(fresh, data);

    expect(await balances(fresh)).toEqual(before.balances);
    expect((await listTransactions(fresh)).length).toBe(before.txs);
    expect(await listFxRates(fresh)).toEqual(before.rates);
    expect((await listCategories(fresh)).some((c) => c.name === 'Pets')).toBe(true);
    const tx = (await listTransactions(fresh)).find((t) => t.note.startsWith('croquettes'));
    expect(tx?.note).toBe('croquettes, "bio"');
    expect(tx?.categoryId).toBe(pets);
    expect((await getSettings(fresh)).reminders).toEqual([{ id: 'a', time: '08:30', on: true }, { id: 'b', time: '20:30', on: false }]);
  });

  it('restoring over existing data replaces it, and restoring twice gives the same result', async () => {
    const a = await createAccount(db, { name: 'Main', type: 'checking', currency: 'EUR', icon: '🏦', color: '#000', openingBalance: 0 });
    await addTransaction(db, { accountId: a, categoryId: null, kind: 'income', amount: 1000, date: '2026-12-01', note: 'x' });
    const data = JSON.parse(JSON.stringify(await exportAll(db))) as BackupData;

    await addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 300, date: '2026-12-03', note: 'later' });
    await importAll(db, data);
    await importAll(db, data);
    const txs = await listTransactions(db);
    expect(txs.map((t) => t.note)).toEqual(['x']);
    expect((await listAccounts(db, true)).length).toBe(1);
  });

  it('rejects a wrong passphrase and a tampered file', async () => {
    await createAccount(db, { name: 'Main', type: 'checking', currency: 'EUR', icon: '🏦', color: '#000', openingBalance: 0 });
    const file = encryptBackup(JSON.stringify(await exportAll(db)), 'correct horse', random);
    expect(() => decryptBackup(file, 'wrong passphrase')).toThrow();
    const env = JSON.parse(file);
    env.data = env.data.slice(0, -4) + (env.data.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(() => decryptBackup(JSON.stringify(env), 'correct horse')).toThrow();
    expect(() => decryptBackup('not json', 'correct horse')).toThrow();
  });

  it('restores a backup made before reminders existed, keeping defaults for the missing setting', async () => {
    const a = await createAccount(db, { name: 'Main', type: 'checking', currency: 'EUR', icon: '🏦', color: '#000', openingBalance: 0 });
    expect(a).toBeTruthy();
    const old = JSON.parse(JSON.stringify(await exportAll(db))) as BackupData;
    delete (old.settings as unknown as Record<string, unknown>).reminders;
    await eraseAll(db);
    await importAll(db, old);
    expect((await getSettings(db)).reminders).toEqual([]);
  });

  it('refuses operations that point to a missing category and leaves the data untouched', async () => {
    const a = await createAccount(db, { name: 'Main', type: 'checking', currency: 'EUR', icon: '🏦', color: '#000', openingBalance: 0 });
    await addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 100, date: '2026-12-01', note: '' });
    const data = JSON.parse(JSON.stringify(await exportAll(db))) as BackupData;
    data.transactions[0].categoryId = 'ghost-category';
    await expect(importAll(db, data)).rejects.toThrow();
    expect((await listTransactions(db)).length).toBe(1);
  });
});
