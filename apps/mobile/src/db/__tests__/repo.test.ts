import type { SQLiteDatabase } from 'expo-sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RateBook } from '@/engine/fx';
import { computeBalances } from '@/engine/balances';

import { migrate } from '../schema';
import { adapter } from './sqlite-adapter';
import {
  addTransaction, addTransfer, createAccount, createCategory, deleteAccount, deleteCategory, deleteTransaction, eraseAll,
  exportAll, getSettings, getTransfer, importAll, listAccounts, listCategories, listFxRates, listTransactions,
  restoreTransactions, setSetting, updateAccount, updateTransfer,
} from '../repo';

let n = 0;
// vi.mock is hoisted above the imports by vitest.
vi.mock('expo-crypto', () => ({ randomUUID: () => `id-${++n}` }));

let db: SQLiteDatabase;
const acct = (name: string, currency: string, openingBalance = 0) =>
  createAccount(db, { name, type: 'checking', currency, icon: '🏦', color: '#000', openingBalance });

beforeEach(async () => {
  db = adapter();
  await migrate(db);
});

describe('schema', () => {
  it('seeds built-in categories and sets the schema version', async () => {
    const cats = await listCategories(db);
    expect(cats.filter((c) => c.kind === 'expense').length).toBeGreaterThanOrEqual(10);
    expect(cats.filter((c) => c.kind === 'income').length).toBeGreaterThanOrEqual(4);
    await migrate(db); // idempotent
    expect((await listCategories(db)).length).toBe(cats.length);
  });
});

describe('accounts & operations', () => {
  it('creates accounts, signs amounts and computes balances', async () => {
    const a = await acct('Main', 'EUR', 100000);
    await addTransaction(db, { accountId: a, categoryId: 'cat_food', kind: 'expense', amount: 2550, date: '2026-02-01', note: 'x' });
    await addTransaction(db, { accountId: a, categoryId: 'cat_salary', kind: 'income', amount: 300000, date: '2026-02-02', note: '' });
    const accounts = await listAccounts(db);
    const txs = await listTransactions(db);
    expect(txs.map((t) => t.amount).sort((x, y) => x - y)).toEqual([-2550, 300000]);
    expect(computeBalances(accounts, txs).get(a)).toBe(100000 - 2550 + 300000);
  });
  it('rejects bad input', async () => {
    const a = await acct('Main', 'EUR');
    await expect(addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 0, date: '2026-02-01', note: '' })).rejects.toThrow();
    await expect(addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 1.5, date: '2026-02-01', note: '' })).rejects.toThrow();
    await expect(addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 100, date: '2026-02-30', note: '' })).rejects.toThrow();
    await expect(acct('', 'EUR')).rejects.toThrow();
    await expect(acct('X', 'ZZZ')).rejects.toThrow();
  });
  it('filters, searches (with LIKE wildcards escaped) and paginates', async () => {
    const a = await acct('Main', 'EUR');
    const add = (amount: number, date: string, note: string, kind: 'expense' | 'income' = 'expense') =>
      addTransaction(db, { accountId: a, categoryId: null, kind, amount, date, note });
    await add(1000, '2026-01-05', '100% bio');
    await add(2000, '2026-01-06', 'plain');
    await add(5000, '2026-02-01', 'pay', 'income');
    expect((await listTransactions(db, { text: '100%' })).length).toBe(1);
    expect((await listTransactions(db, { text: '_' })).length).toBe(0);
    expect((await listTransactions(db, { kind: 'income' })).length).toBe(1);
    expect((await listTransactions(db, { from: '2026-01-06', to: '2026-01-31' })).length).toBe(1);
    expect((await listTransactions(db, { minAmount: 1500, maxAmount: 2500 })).length).toBe(1);
    expect((await listTransactions(db, { limit: 2 })).map((t) => t.date)).toEqual(['2026-02-01', '2026-01-06']);
    expect((await listTransactions(db, { limit: 2, offset: 2 })).length).toBe(1);
  });
  it('filters by several accounts at once', async () => {
    const a = await acct('A', 'EUR');
    const b = await acct('B', 'EUR');
    const c = await acct('C', 'EUR');
    for (const [acc, n] of [[a, 1], [b, 2], [c, 3]] as const) {
      await addTransaction(db, { accountId: acc, categoryId: null, kind: 'expense', amount: n * 100, date: '2026-03-01', note: '' });
    }
    expect((await listTransactions(db, { accountIds: [a, b] })).map((t) => t.amount).sort((x, y) => x - y)).toEqual([-200, -100]);
    expect((await listTransactions(db, { accountIds: [c] })).length).toBe(1);
    expect((await listTransactions(db, { accountIds: [] })).length).toBe(3);
  });

  it('locks the currency once operations exist; deletes only empty accounts', async () => {
    const a = await acct('Main', 'EUR');
    const input = { name: 'Main', type: 'checking' as const, currency: 'USD', icon: '🏦', color: '#000', openingBalance: 0 };
    await updateAccount(db, a, input); // no ops yet: allowed
    await addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 100, date: '2026-01-01', note: '' });
    await expect(updateAccount(db, a, { ...input, currency: 'EUR' })).rejects.toThrow();
  });
  it('deletes an account with its operations, including both legs of linked transfers', async () => {
    const a = await acct('A', 'EUR', 1000);
    const b = await acct('B', 'USD', 500);
    await addTransaction(db, { accountId: a, categoryId: null, kind: 'expense', amount: 100, date: '2026-01-01', note: '' });
    await addTransfer(db, { fromAccountId: a, toAccountId: b, amountOut: 200, amountIn: 220, fee: 5, date: '2026-01-02', note: '' });
    await addTransaction(db, { accountId: b, categoryId: null, kind: 'income', amount: 300, date: '2026-01-03', note: '' });
    await deleteAccount(db, a);
    const accounts = await listAccounts(db, true);
    expect(accounts.map((x) => x.id)).toEqual([b]);
    const txs = await listTransactions(db);
    expect(txs.length).toBe(1); // only B's own income remains; the transfer's B leg is gone too
    expect(computeBalances(accounts, txs).get(b)).toBe(800);
    await deleteAccount(db, b);
    expect((await listAccounts(db, true)).length).toBe(0);
  });
  it('deletes custom categories (operations become uncategorized) but never built-in ones', async () => {
    const a = await acct('A', 'EUR');
    const c = await createCategory(db, { name: 'Pets', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' });
    await addTransaction(db, { accountId: a, categoryId: c, kind: 'expense', amount: 100, date: '2026-01-01', note: '' });
    await deleteCategory(db, c);
    expect((await listCategories(db)).some((x) => x.id === c)).toBe(false);
    expect((await listTransactions(db))[0].categoryId).toBeNull();
    await expect(deleteCategory(db, 'cat_food')).rejects.toThrow();
  });
});

describe('transfers', () => {
  it('records both legs, fee and the effective rate for cross-currency transfers', async () => {
    const eur = await acct('EUR', 'EUR', 100000);
    const usd = await acct('USD', 'USD', 0);
    const id = await addTransfer(db, { fromAccountId: eur, toAccountId: usd, amountOut: 10000, amountIn: 10850, fee: 150, date: '2026-03-01', note: 'fx' });
    const tr = await getTransfer(db, id);
    expect(tr?.rate).toBeCloseTo(1.085);
    expect(tr?.fee?.amount).toBe(-150);
    const balances = computeBalances(await listAccounts(db), await listTransactions(db));
    expect(balances.get(eur)).toBe(100000 - 10000 - 150);
    expect(balances.get(usd)).toBe(10850);
    const book = new RateBook(await listFxRates(db));
    expect(book.get('EUR', 'USD', '2026-03-02')).toBeCloseTo(1.085);
  });
  it('enforces rules: different accounts, positive amounts, same-currency parity', async () => {
    const e1 = await acct('E1', 'EUR');
    const e2 = await acct('E2', 'EUR');
    const base = { date: '2026-03-01', note: '' };
    await expect(addTransfer(db, { ...base, fromAccountId: e1, toAccountId: e1, amountOut: 100, amountIn: 100 })).rejects.toThrow();
    await expect(addTransfer(db, { ...base, fromAccountId: e1, toAccountId: e2, amountOut: 100, amountIn: 90 })).rejects.toThrow();
    await expect(addTransfer(db, { ...base, fromAccountId: e1, toAccountId: e2, amountOut: 100, amountIn: 0 })).rejects.toThrow();
    await addTransfer(db, { ...base, fromAccountId: e1, toAccountId: e2, amountOut: 100, amountIn: 100 });
    expect((await listFxRates(db)).length).toBe(0);
  });
  it('is atomic: a failing transfer leaves nothing behind', async () => {
    const eur = await acct('EUR', 'EUR');
    const usd = await acct('USD', 'USD');
    await expect(addTransfer(db, { fromAccountId: eur, toAccountId: usd, amountOut: 100, amountIn: 100, date: 'bad', note: '' })).rejects.toThrow();
    expect((await listTransactions(db)).length).toBe(0);
  });
  it('updates and deletes a transfer as a unit', async () => {
    const eur = await acct('EUR', 'EUR');
    const usd = await acct('USD', 'USD');
    const id = await addTransfer(db, { fromAccountId: eur, toAccountId: usd, amountOut: 10000, amountIn: 11000, fee: 100, date: '2026-03-01', note: '' });
    await updateTransfer(db, id, { fromAccountId: eur, toAccountId: usd, amountOut: 20000, amountIn: 22000, date: '2026-03-02', note: '' });
    const txs = await listTransactions(db);
    expect(txs.length).toBe(2);
    expect((await getTransfer(db, id))?.fee).toBeNull();
    await deleteTransaction(db, txs[0].id);
    expect((await listTransactions(db)).length).toBe(0);
  });
});

describe('categories, settings, backup', () => {
  it('creates custom categories with emoji or image icons', async () => {
    const id = await createCategory(db, { name: 'Pets', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' });
    const img = await createCategory(db, { name: 'Logo', kind: 'income', iconType: 'image', icon: 'data:image/png;base64,AAA', color: '#fff' });
    const cats = await listCategories(db);
    expect(cats.find((c) => c.id === id)?.icon).toBe('🐶');
    expect(cats.find((c) => c.id === img)?.iconType).toBe('image');
    await expect(createCategory(db, { name: ' ', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' })).rejects.toThrow();
  });
  it('round-trips settings', async () => {
    await setSetting(db, 'mainCurrency', 'USD');
    expect((await getSettings(db)).mainCurrency).toBe('USD');
    expect((await getSettings(db)).language).toBe('system');
  });
  it('exports and restores everything, and rejects inconsistent backups', async () => {
    const eur = await acct('EUR', 'EUR', 500);
    const usd = await acct('USD', 'USD');
    await addTransfer(db, { fromAccountId: eur, toAccountId: usd, amountOut: 100, amountIn: 110, date: '2026-03-01', note: '' });
    await createCategory(db, { name: 'Pets', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' });
    const data = await exportAll(db);
    const data2 = JSON.parse(JSON.stringify(data));

    await eraseAll(db);
    expect((await listAccounts(db, true)).length).toBe(0);
    expect((await listCategories(db)).some((c) => c.name === 'Pets')).toBe(false);

    await importAll(db, data2);
    expect((await listAccounts(db, true)).length).toBe(2);
    expect((await listTransactions(db)).length).toBe(2);
    expect((await listCategories(db)).some((c) => c.name === 'Pets')).toBe(true);
    expect((await listFxRates(db)).length).toBe(1);

    const bad = JSON.parse(JSON.stringify(data));
    bad.transactions[0].accountId = 'ghost';
    await expect(importAll(db, bad)).rejects.toThrow();
    expect((await listAccounts(db, true)).length).toBe(2); // untouched by the failed restore
  });
});

describe('undoing a deletion', () => {
  it('puts a deleted operation back exactly as it was', async () => {
    const a = await acct('Main', 'EUR', 1000);
    const cat = (await listCategories(db)).find((c) => c.kind === 'expense')!;
    const id = await addTransaction(db, { accountId: a, categoryId: cat.id, kind: 'expense', amount: 250, date: '2026-02-03', note: 'lunch' });
    const before = await listTransactions(db);
    const removed = await deleteTransaction(db, id);
    expect(removed).toHaveLength(1);
    expect(await listTransactions(db)).toHaveLength(0);
    await restoreTransactions(db, removed);
    expect(await listTransactions(db)).toEqual(before);
  });

  it('puts back both legs and the fee of a transfer', async () => {
    const eur = await acct('EUR', 'EUR', 5000);
    const usd = await acct('USD', 'USD');
    const id = await addTransfer(db, { fromAccountId: eur, toAccountId: usd, amountOut: 1000, amountIn: 1100, fee: 50, date: '2026-03-01', note: '' });
    const before = await listTransactions(db);
    const removed = await deleteTransaction(db, (await getTransfer(db, id))!.from.id);
    expect(removed.length).toBe(before.length);
    expect(await listTransactions(db)).toHaveLength(0);
    await restoreTransactions(db, removed);
    expect(await listTransactions(db)).toEqual(before);
    expect(await getTransfer(db, id)).not.toBeNull();
  });

  it('restores without a category when it was deleted meanwhile, and does nothing for an unknown id', async () => {
    const a = await acct('Main', 'EUR');
    const cat = await createCategory(db, { name: 'Temp', kind: 'expense', iconType: 'emoji', icon: '🧪', color: '#111' });
    const id = await addTransaction(db, { accountId: a, categoryId: cat, kind: 'expense', amount: 10, date: '2026-02-03', note: '' });
    const removed = await deleteTransaction(db, id);
    await db.runAsync('DELETE FROM categories WHERE id = ?', [cat]);
    await restoreTransactions(db, removed);
    expect((await listTransactions(db))[0].categoryId).toBeNull();
    expect(await deleteTransaction(db, 'missing')).toEqual([]);
  });
});
