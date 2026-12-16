import { unzipSync } from 'fflate';

import { decimalsOf } from './currencies';
import type { ImportRow } from './csv-import';

/** Reads a Money Manager ".mmbackup": a zip (with a few junk bytes in front) holding a SQLite database. */

export const MM_DB_NAME = 'MyFinance.db';

export function isZip(bytes: Uint8Array): boolean {
  for (let i = 0; i < Math.min(bytes.length - 3, 64); i++) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 3 && bytes[i + 3] === 4) return true;
  }
  return false;
}

/** Returns the SQLite file inside the backup, or throws when it is not a Money Manager backup. */
export function extractMmBackupDb(bytes: Uint8Array): Uint8Array {
  let start = 0;
  while (start < bytes.length - 3 && !(bytes[start] === 0x50 && bytes[start + 1] === 0x4b && bytes[start + 2] === 3 && bytes[start + 3] === 4)) start++;
  const files = unzipSync(bytes.subarray(start), { filter: (f) => f.name === MM_DB_NAME });
  const db = files[MM_DB_NAME];
  if (!db) throw new Error('Unrecognized: no Money Manager database in this file');
  return db;
}

export type Query = (sql: string) => Promise<Record<string, unknown>[]>;

// Titles Money Manager leaves empty for its built-in categories, named like ours so they get matched.
const DEFAULT_NAMES: Record<string, string> = {
  DefaultHealth: 'Health', DefaultSalary: 'Salary', DefaultPresent: 'Gifts received', DefaultLeisure: 'Leisure',
  DefaultPercents: 'Investments', DefaultHome: 'Housing', other_income: 'Other income', DefaultCafe: 'Restaurants',
  DefaultEducation: 'Education', DefaultPresents: 'Gifts', DefaultProducts: 'Groceries', DefaultFamily: 'Family',
  DefaultSport: 'Sport', DefaultTransport: 'Transport', other_expense: 'Other',
};

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Turns the database into import rows, with the currency each account uses. */
export async function readMoneyManager(q: Query): Promise<{ rows: ImportRow[]; currencies: Record<string, string> }> {
  const categories = new Map((await q('SELECT uid, title FROM category')).map((r) => [str(r.uid), str(r.title).trim() || DEFAULT_NAMES[str(r.uid)] || str(r.uid)]));
  const accountRows = await q('SELECT uid, title, currencyCode FROM account WHERE isRemoved = 0');
  const accounts = new Map(accountRows.map((r) => [str(r.uid), str(r.title).trim()]));
  const currencies: Record<string, string> = {};
  const cur = new Map<string, string>();
  for (const r of accountRows) {
    const code = str(r.currencyCode).toUpperCase();
    cur.set(str(r.uid), code);
    currencies[str(r.title).trim()] = code;
  }
  const links = new Map<string, string>();
  for (const r of await q('SELECT entityType, entityUid, otherType, otherUid FROM sync_link WHERE isRemoved = 0')) {
    links.set(`${str(r.entityType)}|${str(r.entityUid)}|${str(r.otherType)}`, str(r.otherUid));
  }
  const amountOf = (minor: unknown, accountUid: string) => {
    const d = decimalsOf(cur.get(accountUid) || 'EUR');
    return (Math.abs(Number(minor)) / 10 ** d).toFixed(d);
  };

  const rows: ImportRow[] = [];
  for (const r of await q('SELECT uid, type, amountInAccountCurrency AS amount, date, comment FROM "transaction" WHERE isRemoved = 0')) {
    const accountUid = links.get(`Transaction|${str(r.uid)}|Account`) ?? '';
    const account = accounts.get(accountUid);
    const date = /^\d{4}-\d{2}-\d{2}/.exec(str(r.date))?.[0];
    const kind = str(r.type) === 'Income' ? 'income' : str(r.type) === 'Expense' ? 'expense' : null;
    if (!account || !date || !kind || !(Number(r.amount) > 0)) continue;
    rows.push({ date, time: '', kind, amount: amountOf(r.amount, accountUid), category: categories.get(links.get(`Transaction|${str(r.uid)}|Category`) ?? '') ?? null, account, toAccount: null, note: str(r.comment).trim() });
  }
  for (const r of await q('SELECT uid, fromAmount, date, comment FROM transfer WHERE isRemoved = 0')) {
    const fromUid = links.get(`Transfer|${str(r.uid)}|FromAccount`) ?? '';
    const from = accounts.get(fromUid);
    const to = accounts.get(links.get(`Transfer|${str(r.uid)}|ToAccount`) ?? '');
    const date = /^\d{4}-\d{2}-\d{2}/.exec(str(r.date))?.[0];
    if (!from || !to || !date || from === to || !(Number(r.fromAmount) > 0)) continue;
    rows.push({ date, time: '', kind: 'transfer', amount: amountOf(r.fromAmount, fromUid), category: null, account: from, toAccount: to, note: str(r.comment).trim() });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return { rows, currencies };
}

