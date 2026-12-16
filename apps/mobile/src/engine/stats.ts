import { RateBook } from './fx';
import { computeBalances, computeNetWorth, type AccountLite, type TxLite } from './balances';
import type { Minor } from './money';

export type TxKind = 'income' | 'expense' | 'transfer_out' | 'transfer_in' | 'fee';

export type StatTx = {
  accountId: string;
  currency: string;
  /** Signed minor units in the account's currency. */
  amount: Minor;
  /** ISO date YYYY-MM-DD */
  date: string;
  kind: TxKind;
  categoryId: string | null;
};

export type DateRange = { from: string; to: string };

const isIncome = (t: StatTx) => t.kind === 'income';
const isExpense = (t: StatTx) => t.kind === 'expense' || t.kind === 'fee';
const inRange = (t: StatTx, r: DateRange) => t.date >= r.from && t.date <= r.to;

function toMain(t: StatTx, main: string, book: RateBook): Minor | null {
  return book.convert(Math.abs(t.amount), t.currency, main, t.date);
}

export type Summary = {
  income: Minor;
  expense: Minor;
  net: Minor;
  /** (income - expense) / income, or null when there is no income. */
  savingsRate: number | null;
  avgDailyExpense: Minor;
  count: number;
  /** Number of operations skipped because no exchange rate was available. */
  unconverted: number;
};

export function daysInRange(r: DateRange): number {
  const ms = Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`);
  return Math.floor(ms / 86_400_000) + 1;
}

/** Income, expense and savings for a period, converted to the main currency. Transfers are ignored. */
export function summarize(txs: readonly StatTx[], range: DateRange, main: string, book: RateBook): Summary {
  let income = 0;
  let expense = 0;
  let count = 0;
  let unconverted = 0;
  for (const t of txs) {
    if (!inRange(t, range) || !(isIncome(t) || isExpense(t))) continue;
    const v = toMain(t, main, book);
    if (v === null) {
      unconverted++;
      continue;
    }
    count++;
    if (isIncome(t)) income += v;
    else expense += v;
  }
  const days = Math.max(1, daysInRange(range));
  return {
    income,
    expense,
    net: income - expense,
    savingsRate: income > 0 ? (income - expense) / income : null,
    avgDailyExpense: Math.round(expense / days),
    count,
    unconverted,
  };
}

export type CategoryTotal = { categoryId: string | null; total: Minor; share: number; count: number };

/** Totals per category for expenses or income, sorted by amount (largest first). */
export function byCategory(
  txs: readonly StatTx[],
  kind: 'expense' | 'income',
  range: DateRange,
  main: string,
  book: RateBook,
): CategoryTotal[] {
  const pick = kind === 'expense' ? isExpense : isIncome;
  const map = new Map<string | null, { total: Minor; count: number }>();
  let grand = 0;
  for (const t of txs) {
    if (!inRange(t, range) || !pick(t)) continue;
    const v = toMain(t, main, book);
    if (v === null) continue;
    const key = t.kind === 'fee' ? null : t.categoryId;
    const cur = map.get(key) ?? { total: 0, count: 0 };
    cur.total += v;
    cur.count++;
    map.set(key, cur);
    grand += v;
  }
  return [...map.entries()]
    .map(([categoryId, v]) => ({ categoryId, total: v.total, count: v.count, share: grand ? v.total / grand : 0 }))
    .sort((a, b) => b.total - a.total);
}

export type MonthPoint = { month: string; income: Minor; expense: Minor; net: Minor };

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

/** Add `delta` months to a YYYY-MM key. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, '0')}`;
}

export function monthRange(month: string): DateRange {
  return { from: `${month}-01`, to: lastDayOfMonth(month) };
}

/** Income / expense per month for the `months` months ending at `endMonth` (inclusive). */
export function monthlySeries(
  txs: readonly StatTx[],
  endMonth: string,
  months: number,
  main: string,
  book: RateBook,
): MonthPoint[] {
  const out: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(endMonth, -i);
    const s = summarize(txs, monthRange(month), main, book);
    out.push({ month, income: s.income, expense: s.expense, net: s.net });
  }
  return out;
}

export type DayPoint = { date: string; expense: Minor };

/** Expense per day over a range (days with no spending included, as 0). */
export function dailyExpenses(txs: readonly StatTx[], range: DateRange, main: string, book: RateBook): DayPoint[] {
  const totals = new Map<string, Minor>();
  for (const t of txs) {
    if (!inRange(t, range) || !isExpense(t)) continue;
    const v = toMain(t, main, book);
    if (v !== null) totals.set(t.date, (totals.get(t.date) ?? 0) + v);
  }
  const out: DayPoint[] = [];
  for (let d = Date.parse(`${range.from}T00:00:00Z`); d <= Date.parse(`${range.to}T00:00:00Z`); d += 86_400_000) {
    const date = new Date(d).toISOString().slice(0, 10);
    out.push({ date, expense: totals.get(date) ?? 0 });
  }
  return out;
}

export type NetWorthPoint = { month: string; total: Minor };

/** Net worth at the end of each of the last `months` months, using rates as of that date. */
export function netWorthSeries(
  accounts: readonly AccountLite[],
  txs: readonly TxLite[],
  endMonth: string,
  months: number,
  main: string,
  book: RateBook,
): NetWorthPoint[] {
  const out: NetWorthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(endMonth, -i);
    const date = lastDayOfMonth(month);
    const balances = computeBalances(accounts, txs, date);
    out.push({ month, total: computeNetWorth(accounts, balances, main, book, date).total });
  }
  return out;
}

/** Percentage change helper: null when the previous value is 0. */
export function changeRatio(current: Minor, previous: Minor): number | null {
  return previous === 0 ? null : (current - previous) / Math.abs(previous);
}

/** The period of the same length immediately before `range`. */
export function previousRange(range: DateRange): DateRange {
  const len = daysInRange(range);
  const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  return { from: shift(range.from, -len), to: shift(range.from, -1) };
}
