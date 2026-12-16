import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { notifyDataChanged } from '@/db/events';

import { createAccount, createCategory, listAccounts, listCategories, listTransactions, writeTransfer } from '@/db/repo';
import type { AccountType, Category } from '@/db/types';
import { categoryNames, type ImportRow } from '@/engine/csv-import';
import { convertMinor, type RateBook } from '@/engine/fx';
import { parseAmount } from '@/engine/money';
import { en } from '@/i18n/en';
import { fr } from '@/i18n/fr';
import { COLORS } from '@/lib/emoji';
import { isValidISODate } from '@/lib/dates';

/** What to do with one account name found in the file. */
export type AccountPlan = {
  name: string;
  /** Existing account to merge into, or null to create a new one. */
  existingId: string | null;
  currency: string;
  type: AccountType;
  /** Balance the account has today in the other app (new accounts only). Empty = start from 0. */
  currentBalance: string;
};

export type ImportReport = {
  imported: number;
  transfers: number;
  duplicates: number;
  /** Cross-currency transfers with no known rate. */
  noRate: number;
  newAccounts: number;
  newCategories: number;
};

// Names used by other apps that mean one of our built-in categories.
const ALIASES: Record<string, string> = {
  transportation: 'cat.transport',
  refunds: 'cat.refund',
  refund: 'cat.refund',
  salary: 'cat.salary',
  bills: 'cat.bills',
  utilities: 'cat.bills',
  health: 'cat.health',
  gifts: 'cat.gifts',
  housing: 'cat.housing',
  rent: 'cat.housing',
  entertainment: 'cat.leisure',
  leisure: 'cat.leisure',
  education: 'cat.education',
  family: 'cat.family',
  travel: 'cat.travel',
  investments: 'cat.invest',
  freelance: 'cat.freelance',
};

const EMOJI_GUESS: [RegExp, string][] = [
  [/food|nourriture|restaurant|repas/i, '🍽️'], [/cloth|vêtement|habit/i, '👕'], [/social|sortie|couple/i, '🎉'],
  [/immobilier|maison|loyer|home/i, '🏠'], [/car|voiture|fuel|essence/i, '🚗'], [/phone|téléphone/i, '📱'],
  [/pet|animaux/i, '🐶'], [/sport/i, '🏃'], [/beauty|beauté/i, '💄'],
];

/** Built-in labels (both languages) and aliases → category id, per kind, plus the user's own category names. */
function categoryIndex(existing: readonly Category[]): Map<string, string> {
  const idx = new Map<string, string>();
  const keyOf = (kind: string, name: string) => `${kind}|${name.trim().toLowerCase()}`;
  const byNameKey = new Map<string, Category>();
  for (const c of existing) {
    if (c.nameKey) {
      byNameKey.set(c.nameKey, c);
      for (const label of [en[c.nameKey as keyof typeof en], fr[c.nameKey as keyof typeof fr]]) if (label) idx.set(keyOf(c.kind, label), c.id);
    } else if (c.name) idx.set(keyOf(c.kind, c.name), c.id);
  }
  for (const [alias, nameKey] of Object.entries(ALIASES)) {
    const c = byNameKey.get(nameKey);
    if (c) idx.set(keyOf(c.kind, alias), c.id);
  }
  return idx;
}

const uid = () => Crypto.randomUUID();
const k = (kind: string, name: string) => `${kind}|${name.trim().toLowerCase()}`;

type Prepared =
  | { type: 'op'; accountId: string; categoryId: string | null; kind: 'income' | 'expense'; minor: number; row: ImportRow }
  | { type: 'transfer'; fromId: string; toId: string; out: number; in: number; row: ImportRow };

/**
 * Imports parsed rows: creates the new accounts and categories, then writes every operation in one
 * transaction. Operations that already exist (same account, date, amount and note) are skipped, so a
 * file can be imported twice safely.
 */
export async function importOperations(db: SQLiteDatabase, rows: readonly ImportRow[], plans: readonly AccountPlan[], book: RateBook, today: string): Promise<ImportReport> {
  const currencyOf = new Map<string, string>();
  const existingAccounts = await listAccounts(db, true);
  for (const p of plans) currencyOf.set(p.name, p.existingId ? (existingAccounts.find((a) => a.id === p.existingId)?.currency ?? p.currency) : p.currency);

  // Net flow per account name (operations up to today), to derive opening balances of new accounts.
  const net = new Map<string, number>();
  const bump = (name: string, v: number) => net.set(name, (net.get(name) ?? 0) + v);
  for (const r of rows) {
    if (r.date > today) continue;
    const cur = currencyOf.get(r.account);
    if (!cur) continue;
    const out = parseAmount(r.amount, cur);
    if (out === null) continue;
    if (r.kind === 'transfer') {
      bump(r.account, -out);
      const toCur = currencyOf.get(r.toAccount ?? '');
      const rate = toCur && toCur !== cur ? book.get(cur, toCur, r.date) : 1;
      if (toCur && rate !== null) bump(r.toAccount!, toCur === cur ? out : convertMinor(out, cur, toCur, rate));
    } else bump(r.account, r.kind === 'income' ? out : -out);
  }

  const idByName = new Map<string, string>();
  let newAccounts = 0;
  for (const p of plans) {
    if (p.existingId) {
      idByName.set(p.name, p.existingId);
      continue;
    }
    const current = p.currentBalance.trim() ? parseAmount(p.currentBalance, p.currency) : null;
    const opening = current === null ? 0 : current - (net.get(p.name) ?? 0);
    // Two apps can both have a "Cash": keep them apart by adding the currency to the new name.
    const taken = (await listAccounts(db, true)).some((a) => a.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    idByName.set(p.name, await createAccount(db, { name: taken ? `${p.name} (${p.currency})` : p.name, type: p.type, currency: p.currency, icon: p.type === 'cash' ? '💵' : p.type === 'card' ? '💳' : '🏦', color: COLORS[(newAccounts + 4) % COLORS.length], openingBalance: opening }));
    newAccounts++;
  }

  const cats = await listCategories(db, true);
  const index = categoryIndex(cats);
  let newCategories = 0;
  for (const c of categoryNames(rows)) {
    if (index.has(k(c.kind, c.name))) continue;
    const icon = EMOJI_GUESS.find(([re]) => re.test(c.name))?.[1] ?? '🏷️';
    index.set(k(c.kind, c.name), await createCategory(db, { name: c.name, kind: c.kind, iconType: 'emoji', icon, color: COLORS[(newCategories + 2) % COLORS.length] }));
    newCategories++;
  }

  // Existing operations on the target accounts, to skip what is already there.
  const seen = new Map<string, number>();
  const sig = (accountId: string, date: string, signed: number, note: string) => `${accountId}|${date}|${signed}|${note.trim()}`;
  const touched = new Set([...idByName.values()]);
  for (const t of await listTransactions(db)) if (touched.has(t.accountId)) seen.set(sig(t.accountId, t.date, t.amount, t.note), (seen.get(sig(t.accountId, t.date, t.amount, t.note)) ?? 0) + 1);

  const report: ImportReport = { imported: 0, transfers: 0, duplicates: 0, noRate: 0, newAccounts, newCategories };
  const prepared: Prepared[] = [];
  for (const r of rows) {
    if (!isValidISODate(r.date)) continue;
    const accountId = idByName.get(r.account);
    const accCur = currencyOf.get(r.account);
    if (!accountId || !accCur) continue;
    const minor = parseAmount(r.amount, accCur);
    if (minor === null || minor <= 0) continue;
    if (r.kind === 'transfer') {
      const toId = idByName.get(r.toAccount ?? '');
      const toCur = currencyOf.get(r.toAccount ?? '');
      if (!toId || !toCur) continue;
      const rate = toCur === accCur ? 1 : book.get(accCur, toCur, r.date);
      if (rate === null) {
        report.noRate++;
        continue;
      }
      const s = sig(accountId, r.date, -minor, r.note);
      if ((seen.get(s) ?? 0) > 0) {
        seen.set(s, (seen.get(s) ?? 0) - 1);
        report.duplicates++;
        continue;
      }
      prepared.push({ type: 'transfer', fromId: accountId, toId, out: minor, in: toCur === accCur ? minor : convertMinor(minor, accCur, toCur, rate), row: r });
    } else {
      const signed = r.kind === 'income' ? minor : -minor;
      const s = sig(accountId, r.date, signed, r.note);
      if ((seen.get(s) ?? 0) > 0) {
        seen.set(s, (seen.get(s) ?? 0) - 1);
        report.duplicates++;
        continue;
      }
      const categoryId = r.category ? (index.get(k(r.kind, r.category)) ?? null) : null;
      prepared.push({ type: 'op', accountId, categoryId, kind: r.kind, minor, row: r });
    }
  }

  await db.withTransactionAsync(async () => {
    for (const p of prepared) {
      const created = `${p.row.date}T${p.row.time || '12:00'}:00.000Z`;
      if (p.type === 'op') {
        const cur = currencyOf.get(p.row.account)!;
        await db.runAsync(
          `INSERT INTO transactions (id, account_id, category_id, kind, amount, currency, date, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [uid(), p.accountId, p.categoryId, p.kind, p.kind === 'income' ? p.minor : -p.minor, cur, p.row.date, p.row.note, created],
        );
        report.imported++;
      } else {
        await writeTransfer(db, uid(), { fromAccountId: p.fromId, toAccountId: p.toId, amountOut: p.out, amountIn: p.in, date: p.row.date, note: p.row.note });
        report.transfers++;
      }
    }
  });
  notifyDataChanged();
  return report;
}
