import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { sortAccounts } from '@/engine/account-order';
import { isCurrencyCode } from '@/engine/currencies';
import { effectiveRate } from '@/engine/fx';
import type { FxRate } from '@/engine/fx';
import type { Feed } from '@/engine/rate-feed';
import type { TxKind } from '@/engine/stats';
import { isValidISODate } from '@/lib/dates';

import { notifyDataChanged } from './events';
import {
  DEFAULT_SETTINGS,
  type Account,
  type AccountType,
  type Category,
  type CategoryKind,
  type RateRow,
  type Settings,
  type Transaction,
} from './types';

const uid = () => Crypto.randomUUID();
const nowISO = () => new Date().toISOString();

// ---------- settings ----------

export async function getSettings(db: SQLiteDatabase): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      /* ignore corrupt value, keep default */
    }
  }
  return out as Settings;
}

export async function setSetting<K extends keyof Settings>(db: SQLiteDatabase, key: K, value: Settings[K]): Promise<void> {
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    key,
    JSON.stringify(value),
  ]);
  notifyDataChanged();
}

// ---------- accounts ----------

type AccountRow = {
  id: string; name: string; type: AccountType; currency: string; icon: string; color: string;
  opening_balance: number; archived: number; sort_order: number;
};
const toAccount = (r: AccountRow): Account => ({
  id: r.id, name: r.name, type: r.type, currency: r.currency, icon: r.icon, color: r.color,
  openingBalance: r.opening_balance, archived: !!r.archived, sortOrder: r.sort_order,
});

export async function listAccounts(db: SQLiteDatabase, includeArchived = false): Promise<Account[]> {
  const rows = await db.getAllAsync<AccountRow>(
    `SELECT * FROM accounts ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY created_at`,
  );
  return sortAccounts(rows.map(toAccount));
}

export type AccountInput = Pick<Account, 'name' | 'type' | 'currency' | 'icon' | 'color' | 'openingBalance'>;

function validateAccount(a: AccountInput) {
  if (!a.name.trim()) throw new Error('Account name is required');
  if (!isCurrencyCode(a.currency)) throw new Error(`Unknown currency ${a.currency}`);
  if (!Number.isSafeInteger(a.openingBalance)) throw new Error('Invalid opening balance');
}

export async function createAccount(db: SQLiteDatabase, a: AccountInput): Promise<string> {
  validateAccount(a);
  const id = uid();
  const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM accounts');
  await db.runAsync(
    `INSERT INTO accounts (id, name, type, currency, icon, color, opening_balance, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, a.name.trim(), a.type, a.currency, a.icon, a.color, a.openingBalance, (max?.m ?? 0) + 1, nowISO()],
  );
  notifyDataChanged();
  return id;
}

/** The currency of an account cannot change once it has operations. */
export async function updateAccount(db: SQLiteDatabase, id: string, a: AccountInput): Promise<void> {
  validateAccount(a);
  const cur = await db.getFirstAsync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [id]);
  if (!cur) throw new Error('Account not found');
  if (cur.currency !== a.currency) {
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions WHERE account_id = ?', [id]);
    if ((n?.n ?? 0) > 0) throw new Error('Cannot change the currency of an account that has operations');
  }
  await db.runAsync(
    'UPDATE accounts SET name = ?, type = ?, currency = ?, icon = ?, color = ?, opening_balance = ? WHERE id = ?',
    [a.name.trim(), a.type, a.currency, a.icon, a.color, a.openingBalance, id],
  );
  notifyDataChanged();
}

export async function setAccountArchived(db: SQLiteDatabase, id: string, archived: boolean): Promise<void> {
  await db.runAsync('UPDATE accounts SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
  notifyDataChanged();
}

export async function countAccountOperations(db: SQLiteDatabase, id: string): Promise<number> {
  const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions WHERE account_id = ?', [id]);
  return n?.n ?? 0;
}

/**
 * Permanently deletes an account and all its operations. Transfers touching the account are removed
 * entirely (both legs and fee), so the other account is never left with a one-sided transfer.
 */
export async function deleteAccount(db: SQLiteDatabase, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'DELETE FROM transactions WHERE transfer_id IN (SELECT transfer_id FROM transactions WHERE account_id = ? AND transfer_id IS NOT NULL)',
      [id],
    );
    await db.runAsync('DELETE FROM transactions WHERE account_id = ?', [id]);
    await db.runAsync('DELETE FROM accounts WHERE id = ?', [id]);
  });
  notifyDataChanged();
}

// ---------- categories ----------

type CategoryRow = {
  id: string; name_key: string | null; name: string | null; kind: CategoryKind; icon_type: 'emoji' | 'image';
  icon: string; color: string; is_default: number; archived: number; sort_order: number;
};
const toCategory = (r: CategoryRow): Category => ({
  id: r.id, nameKey: r.name_key, name: r.name, kind: r.kind, iconType: r.icon_type, icon: r.icon,
  color: r.color, isDefault: !!r.is_default, archived: !!r.archived, sortOrder: r.sort_order,
});

export async function listCategories(db: SQLiteDatabase, includeArchived = false): Promise<Category[]> {
  const rows = await db.getAllAsync<CategoryRow>(
    `SELECT * FROM categories ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY kind, sort_order, name`,
  );
  return rows.map(toCategory);
}

export type CategoryInput = { name: string; kind: CategoryKind; iconType: 'emoji' | 'image'; icon: string; color: string };

export async function createCategory(db: SQLiteDatabase, c: CategoryInput): Promise<string> {
  if (!c.name.trim()) throw new Error('Category name is required');
  if (!c.icon) throw new Error('Category icon is required');
  const id = uid();
  const max = await db.getFirstAsync<{ m: number | null }>(
    'SELECT MAX(sort_order) AS m FROM categories WHERE kind = ? AND sort_order < 99',
    [c.kind],
  );
  await db.runAsync(
    'INSERT INTO categories (id, name, kind, icon_type, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, c.name.trim(), c.kind, c.iconType, c.icon, c.color, (max?.m ?? 0) + 1],
  );
  notifyDataChanged();
  return id;
}

/** Built-in categories keep their translated name; only icon and color can change. */
export async function updateCategory(db: SQLiteDatabase, id: string, c: Partial<CategoryInput>): Promise<void> {
  const cur = await db.getFirstAsync<CategoryRow>('SELECT * FROM categories WHERE id = ?', [id]);
  if (!cur) throw new Error('Category not found');
  const name = cur.is_default ? cur.name : (c.name ?? cur.name);
  if (!cur.is_default && !name?.trim()) throw new Error('Category name is required');
  await db.runAsync('UPDATE categories SET name = ?, icon_type = ?, icon = ?, color = ? WHERE id = ?', [
    name,
    c.iconType ?? cur.icon_type,
    c.icon ?? cur.icon,
    c.color ?? cur.color,
    id,
  ]);
  notifyDataChanged();
}

/** Deletes a custom category (built-in ones can only be archived). Its operations become uncategorized. */
export async function deleteCategory(db: SQLiteDatabase, id: string): Promise<void> {
  const cur = await db.getFirstAsync<{ is_default: number }>('SELECT is_default FROM categories WHERE id = ?', [id]);
  if (!cur) return;
  if (cur.is_default) throw new Error('Built-in categories cannot be deleted; archive them instead');
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE transactions SET category_id = NULL WHERE category_id = ?', [id]);
    await db.runAsync('DELETE FROM categories WHERE id = ?', [id]);
  });
  notifyDataChanged();
}

export async function setCategoryArchived(db: SQLiteDatabase, id: string, archived: boolean): Promise<void> {
  await db.runAsync('UPDATE categories SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
  notifyDataChanged();
}

// ---------- transactions ----------

type TxRow = {
  id: string; account_id: string; category_id: string | null; kind: TxKind; amount: number; currency: string;
  date: string; note: string; transfer_id: string | null; created_at: string;
};
const toTx = (r: TxRow): Transaction => ({
  id: r.id, accountId: r.account_id, categoryId: r.category_id, kind: r.kind, amount: r.amount,
  currency: r.currency, date: r.date, note: r.note, transferId: r.transfer_id, createdAt: r.created_at,
});

export const NO_CATEGORY = '__none__';

export type TxFilter = {
  accountId?: string;
  /** Any of these accounts (e.g. an expense paid from two accounts). */
  accountIds?: string[];
  categoryId?: string;
  /** Any of these categories; NO_CATEGORY stands for operations without one. */
  categoryIds?: string[];
  /** Only operations in this currency. */
  currency?: string;
  kind?: TxKind | 'transfer';
  text?: string;
  from?: string;
  to?: string;
  /** Absolute amount bounds, minor units (in each operation's own currency). */
  minAmount?: number;
  maxAmount?: number;
  limit?: number;
  offset?: number;
};

export async function listTransactions(db: SQLiteDatabase, f: TxFilter = {}): Promise<Transaction[]> {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (f.accountId) { where.push('account_id = ?'); args.push(f.accountId); }
  if (f.accountIds?.length) { where.push(`account_id IN (${f.accountIds.map(() => '?').join(',')})`); args.push(...f.accountIds); }
  if (f.categoryId) { where.push('category_id = ?'); args.push(f.categoryId); }
  if (f.categoryIds?.length) {
    const ids = f.categoryIds.filter((x) => x !== NO_CATEGORY);
    const parts: string[] = [];
    if (ids.length) { parts.push(`category_id IN (${ids.map(() => '?').join(',')})`); args.push(...ids); }
    if (ids.length !== f.categoryIds.length) parts.push('category_id IS NULL');
    where.push(`(${parts.join(' OR ')})`);
  }
  if (f.currency) { where.push('currency = ?'); args.push(f.currency); }
  if (f.kind === 'transfer') where.push("kind IN ('transfer_out','transfer_in','fee')");
  else if (f.kind) { where.push('kind = ?'); args.push(f.kind); }
  if (f.text?.trim()) {
    where.push("note LIKE ? ESCAPE '\\'");
    args.push(`%${f.text.trim().replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (f.from) { where.push('date >= ?'); args.push(f.from); }
  if (f.to) { where.push('date <= ?'); args.push(f.to); }
  if (f.minAmount !== undefined) { where.push('ABS(amount) >= ?'); args.push(f.minAmount); }
  if (f.maxAmount !== undefined) { where.push('ABS(amount) <= ?'); args.push(f.maxAmount); }
  let sql = `SELECT * FROM transactions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC, id`;
  if (f.limit !== undefined) {
    sql += ' LIMIT ? OFFSET ?';
    args.push(f.limit, f.offset ?? 0);
  }
  return (await db.getAllAsync<TxRow>(sql, args)).map(toTx);
}

export async function getTransaction(db: SQLiteDatabase, id: string): Promise<Transaction | null> {
  const r = await db.getFirstAsync<TxRow>('SELECT * FROM transactions WHERE id = ?', [id]);
  return r ? toTx(r) : null;
}

export type TxInput = {
  accountId: string;
  categoryId: string | null;
  kind: 'income' | 'expense';
  /** Positive minor units; the sign is derived from `kind`. */
  amount: number;
  date: string;
  note: string;
};

async function accountCurrency(db: SQLiteDatabase, id: string): Promise<string> {
  const a = await db.getFirstAsync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [id]);
  if (!a) throw new Error('Account not found');
  return a.currency;
}

function validateTx(t: TxInput) {
  if (!Number.isSafeInteger(t.amount) || t.amount <= 0) throw new Error('Amount must be positive');
  if (!isValidISODate(t.date)) throw new Error('Invalid date');
}

export async function addTransaction(db: SQLiteDatabase, t: TxInput): Promise<string> {
  validateTx(t);
  const currency = await accountCurrency(db, t.accountId);
  const id = uid();
  await db.runAsync(
    `INSERT INTO transactions (id, account_id, category_id, kind, amount, currency, date, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, t.accountId, t.categoryId, t.kind, t.kind === 'income' ? t.amount : -t.amount, currency, t.date, t.note.trim(), nowISO()],
  );
  notifyDataChanged();
  return id;
}

export async function updateTransaction(db: SQLiteDatabase, id: string, t: TxInput): Promise<void> {
  validateTx(t);
  const cur = await getTransaction(db, id);
  if (!cur) throw new Error('Operation not found');
  if (cur.transferId) throw new Error('Edit transfers from the transfer screen');
  const currency = await accountCurrency(db, t.accountId);
  await db.runAsync(
    'UPDATE transactions SET account_id = ?, category_id = ?, kind = ?, amount = ?, currency = ?, date = ?, note = ? WHERE id = ?',
    [t.accountId, t.categoryId, t.kind, t.kind === 'income' ? t.amount : -t.amount, currency, t.date, t.note.trim(), id],
  );
  notifyDataChanged();
}

/**
 * Deleting any leg of a transfer deletes the whole transfer (both legs and the fee).
 * Returns what was removed so the caller can offer to undo it with {@link restoreTransactions}.
 */
export async function deleteTransaction(db: SQLiteDatabase, id: string): Promise<Transaction[]> {
  const cur = await getTransaction(db, id);
  if (!cur) return [];
  const rows = cur.transferId
    ? await db.getAllAsync<TxRow>('SELECT * FROM transactions WHERE transfer_id = ?', [cur.transferId])
    : [];
  const removed = cur.transferId ? rows.map(toTx) : [cur];
  if (cur.transferId) await db.runAsync('DELETE FROM transactions WHERE transfer_id = ?', [cur.transferId]);
  else await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
  notifyDataChanged();
  return removed;
}

/** Puts back operations removed by {@link deleteTransaction}, all or nothing. A category deleted meanwhile becomes "none". */
export async function restoreTransactions(db: SQLiteDatabase, txs: Transaction[]): Promise<void> {
  if (txs.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const x of txs) {
      const category = x.categoryId ? await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE id = ?', [x.categoryId]) : null;
      await db.runAsync(
        `INSERT OR REPLACE INTO transactions (id, account_id, category_id, kind, amount, currency, date, note, transfer_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [x.id, x.accountId, category ? x.categoryId : null, x.kind, x.amount, x.currency, x.date, x.note, x.transferId, x.createdAt],
      );
    }
  });
  notifyDataChanged();
}

// ---------- transfers ----------

export type TransferInput = {
  fromAccountId: string;
  toAccountId: string;
  /** Positive minor units leaving the source account (in its currency). */
  amountOut: number;
  /** Positive minor units arriving on the destination (in its currency). */
  amountIn: number;
  /** Optional fee, positive minor units in the source currency, charged on top of amountOut. */
  fee?: number;
  date: string;
  note: string;
};

export type TransferView = {
  transferId: string;
  from: Transaction;
  to: Transaction;
  fee: Transaction | null;
  rate: number;
};

function validateTransfer(t: TransferInput, fromCur: string, toCur: string) {
  if (t.fromAccountId === t.toAccountId) throw new Error('Source and destination must differ');
  if (!Number.isSafeInteger(t.amountOut) || t.amountOut <= 0) throw new Error('Amount sent must be positive');
  if (!Number.isSafeInteger(t.amountIn) || t.amountIn <= 0) throw new Error('Amount received must be positive');
  if (fromCur === toCur && t.amountIn !== t.amountOut) {
    throw new Error('Same-currency transfers must receive exactly what is sent (use the fee field for costs)');
  }
  if (t.fee !== undefined && (!Number.isSafeInteger(t.fee) || t.fee < 0)) throw new Error('Invalid fee');
  if (!isValidISODate(t.date)) throw new Error('Invalid date');
}

/**
 * Writes the legs of a transfer. Existing legs (by kind) are updated in place so their ids stay stable:
 * this keeps concurrent edits from several devices pointing at the same rows when syncing.
 */
export async function writeTransfer(db: SQLiteDatabase, transferId: string, t: TransferInput): Promise<void> {
  const fromCur = await accountCurrency(db, t.fromAccountId);
  const toCur = await accountCurrency(db, t.toAccountId);
  validateTransfer(t, fromCur, toCur);
  const existing = new Map(
    (await db.getAllAsync<{ id: string; kind: TxKind }>('SELECT id, kind FROM transactions WHERE transfer_id = ?', [transferId])).map(
      (r) => [r.kind, r.id] as const,
    ),
  );
  const created = nowISO();
  const write = async (accountId: string, kind: TxKind, amount: number, currency: string) => {
    const id = existing.get(kind);
    if (id) {
      await db.runAsync(
        'UPDATE transactions SET account_id = ?, kind = ?, amount = ?, currency = ?, date = ?, note = ? WHERE id = ?',
        [accountId, kind, amount, currency, t.date, t.note.trim(), id],
      );
    } else {
      await db.runAsync(
        `INSERT INTO transactions (id, account_id, category_id, kind, amount, currency, date, note, transfer_id, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
        [uid(), accountId, kind, amount, currency, t.date, t.note.trim(), transferId, created],
      );
    }
  };
  await write(t.fromAccountId, 'transfer_out', -t.amountOut, fromCur);
  await write(t.toAccountId, 'transfer_in', t.amountIn, toCur);
  if (t.fee && t.fee > 0) await write(t.fromAccountId, 'fee', -t.fee, fromCur);
  else if (existing.has('fee')) await db.runAsync('DELETE FROM transactions WHERE id = ?', [existing.get('fee')!]);
  if (fromCur !== toCur) {
    // The rate actually obtained also feeds the net-worth and statistics conversions.
    await upsertRateNoNotify(db, {
      base: fromCur, quote: toCur, rate: effectiveRate(t.amountOut, fromCur, t.amountIn, toCur), asOf: t.date, source: 'transfer',
    });
  }
}

export async function addTransfer(db: SQLiteDatabase, t: TransferInput): Promise<string> {
  const transferId = uid();
  await db.withTransactionAsync(() => writeTransfer(db, transferId, t));
  notifyDataChanged();
  return transferId;
}

export async function updateTransfer(db: SQLiteDatabase, transferId: string, t: TransferInput): Promise<void> {
  await db.withTransactionAsync(() => writeTransfer(db, transferId, t));
  notifyDataChanged();
}

export async function getTransfer(db: SQLiteDatabase, transferId: string): Promise<TransferView | null> {
  const rows = (await db.getAllAsync<TxRow>('SELECT * FROM transactions WHERE transfer_id = ?', [transferId])).map(toTx);
  const from = rows.find((r) => r.kind === 'transfer_out');
  const to = rows.find((r) => r.kind === 'transfer_in');
  if (!from || !to) return null;
  return {
    transferId, from, to, fee: rows.find((r) => r.kind === 'fee') ?? null,
    rate: effectiveRate(-from.amount, from.currency, to.amount, to.currency),
  };
}

// ---------- exchange rates ----------

type RateDbRow = { base: string; quote: string; rate: string; as_of: string; source: RateRow['source'] };
const toRate = (r: RateDbRow): RateRow => ({ base: r.base, quote: r.quote, rate: Number(r.rate), asOf: r.as_of, source: r.source });

export async function listRates(db: SQLiteDatabase): Promise<RateRow[]> {
  return (await db.getAllAsync<RateDbRow>('SELECT * FROM exchange_rates ORDER BY as_of DESC, base, quote')).map(toRate);
}

export async function listFxRates(db: SQLiteDatabase): Promise<FxRate[]> {
  return (await listRates(db)).map(({ base, quote, rate, asOf }) => ({ base, quote, rate, asOf }));
}

async function upsertRateNoNotify(db: SQLiteDatabase, r: RateRow): Promise<void> {
  if (!isCurrencyCode(r.base) || !isCurrencyCode(r.quote) || r.base === r.quote) throw new Error('Invalid currency pair');
  if (!(r.rate > 0) || !Number.isFinite(r.rate)) throw new Error('Rate must be positive');
  if (!isValidISODate(r.asOf)) throw new Error('Invalid date');
  await db.runAsync(
    `INSERT INTO exchange_rates (base, quote, rate, as_of, source) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(base, quote, as_of) DO UPDATE SET rate = excluded.rate, source = excluded.source`,
    [r.base, r.quote, String(r.rate), r.asOf, r.source],
  );
}

export async function upsertRate(db: SQLiteDatabase, r: RateRow): Promise<void> {
  await upsertRateNoNotify(db, r);
  notifyDataChanged();
}

/**
 * Stores online rates. A row the user entered (manual) or that came from a transfer is never overwritten:
 * only rows that are already online-sourced are refreshed for the same pair and date.
 */
export async function saveApiRates(db: SQLiteDatabase, rows: readonly { base: string; quote: string; rate: number; asOf: string }[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const r of rows) {
      if (!isCurrencyCode(r.base) || !isCurrencyCode(r.quote) || r.base === r.quote) continue; // provider knows more codes than we do
      if (!(r.rate > 0) || !Number.isFinite(r.rate) || !isValidISODate(r.asOf)) continue;
      await db.runAsync(
        `INSERT INTO exchange_rates (base, quote, rate, as_of, source) VALUES (?, ?, ?, ?, 'api')
         ON CONFLICT(base, quote, as_of) DO UPDATE SET rate = excluded.rate WHERE exchange_rates.source = 'api'`,
        [r.base, r.quote, String(r.rate), r.asOf],
      );
    }
  });
  notifyDataChanged();
}

export async function deleteRate(db: SQLiteDatabase, base: string, quote: string, asOf: string): Promise<void> {
  await db.runAsync('DELETE FROM exchange_rates WHERE base = ? AND quote = ? AND as_of = ?', [base, quote, asOf]);
  notifyDataChanged();
}

// ---------- rate cache (offline converter) ----------

export type CachedFeed = { feed: Feed; fetchedAt: string };

/** Keeps the last few downloaded feeds so the converter keeps working offline. Not synced, not backed up. */
export async function saveRateCache(db: SQLiteDatabase, feed: Feed, fetchedAt: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO rate_cache (base, feed_date, fetched_at, rates) VALUES (?, ?, ?, ?)
     ON CONFLICT(base) DO UPDATE SET feed_date = excluded.feed_date, fetched_at = excluded.fetched_at, rates = excluded.rates`,
    [feed.base, feed.date, fetchedAt, JSON.stringify(feed.rates)],
  );
  await db.runAsync('DELETE FROM rate_cache WHERE base NOT IN (SELECT base FROM rate_cache ORDER BY fetched_at DESC LIMIT 3)');
}

/** The most recently downloaded feed. Any base works: every pair can be derived from one feed. */
export async function loadRateCache(db: SQLiteDatabase): Promise<CachedFeed | null> {
  const r = await db.getFirstAsync<{ base: string; feed_date: string; fetched_at: string; rates: string }>(
    'SELECT * FROM rate_cache ORDER BY fetched_at DESC LIMIT 1',
  );
  if (!r) return null;
  try {
    return { feed: { base: r.base, date: r.feed_date, rates: JSON.parse(r.rates) as Record<string, number> }, fetchedAt: r.fetched_at };
  } catch {
    return null;
  }
}

// ---------- backup ----------

export type BackupData = {
  version: 1;
  exportedAt: string;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  rates: RateRow[];
};

export async function exportAll(db: SQLiteDatabase): Promise<BackupData> {
  return {
    version: 1,
    exportedAt: nowISO(),
    settings: await getSettings(db),
    accounts: await listAccounts(db, true),
    categories: await listCategories(db, true),
    transactions: await listTransactions(db),
    rates: await listRates(db),
  };
}

/** Replaces ALL local data with the backup content, atomically. */
export async function importAll(db: SQLiteDatabase, data: BackupData): Promise<void> {
  if (data?.version !== 1 || !Array.isArray(data.accounts) || !Array.isArray(data.transactions)) {
    throw new Error('Invalid backup content');
  }
  const accountIds = new Set(data.accounts.map((a) => a.id));
  const categoryIds = new Set((data.categories ?? []).map((c) => c.id));
  for (const t of data.transactions) {
    if (!accountIds.has(t.accountId) || (t.categoryId !== null && !categoryIds.has(t.categoryId)) || !Number.isSafeInteger(t.amount) || !isValidISODate(t.date)) {
      throw new Error('Backup contains inconsistent operations');
    }
  }
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM transactions; DELETE FROM exchange_rates; DELETE FROM categories; DELETE FROM accounts; DELETE FROM settings;');
    for (const a of data.accounts) {
      await db.runAsync(
        `INSERT INTO accounts (id, name, type, currency, icon, color, opening_balance, archived, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [a.id, a.name, a.type, a.currency, a.icon, a.color, a.openingBalance, a.archived ? 1 : 0, a.sortOrder, nowISO()],
      );
    }
    for (const c of data.categories) {
      await db.runAsync(
        'INSERT INTO categories (id, name_key, name, kind, icon_type, icon, color, is_default, archived, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [c.id, c.nameKey, c.name, c.kind, c.iconType, c.icon, c.color, c.isDefault ? 1 : 0, c.archived ? 1 : 0, c.sortOrder],
      );
    }
    for (const t of data.transactions) {
      await db.runAsync(
        `INSERT INTO transactions (id, account_id, category_id, kind, amount, currency, date, note, transfer_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [t.id, t.accountId, t.categoryId, t.kind, t.amount, t.currency, t.date, t.note, t.transferId, t.createdAt],
      );
    }
    for (const r of data.rates) {
      await db.runAsync('INSERT INTO exchange_rates (base, quote, rate, as_of, source) VALUES (?, ?, ?, ?, ?)', [
        r.base, r.quote, String(r.rate), r.asOf, r.source,
      ]);
    }
    for (const [k, v] of Object.entries(data.settings ?? {})) {
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', [k, JSON.stringify(v)]);
    }
  });
  notifyDataChanged();
}

/** Wipes every operation, account, custom category and rate, then restores built-in categories. */
export async function eraseAll(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM transactions; DELETE FROM exchange_rates; DELETE FROM accounts; DELETE FROM settings;');
    await db.execAsync('DELETE FROM categories WHERE is_default = 0; UPDATE categories SET archived = 0 WHERE archived = 1;');
  });
  notifyDataChanged();
}
