import { RateBook } from './fx';
import type { Minor } from './money';

export type AccountLite = { id: string; currency: string; openingBalance: Minor; archived?: boolean };
/** `amount` is signed: positive = money in, negative = money out, in the account's currency. */
export type TxLite = { accountId: string; amount: Minor; date: string };

export function computeBalances(accounts: readonly AccountLite[], txs: readonly TxLite[], upTo?: string): Map<string, Minor> {
  const balances = new Map<string, Minor>(accounts.map((a) => [a.id, a.openingBalance]));
  for (const t of txs) {
    if (upTo && t.date > upTo) continue;
    if (balances.has(t.accountId)) balances.set(t.accountId, (balances.get(t.accountId) ?? 0) + t.amount);
  }
  return balances;
}

export type NetWorth = {
  total: Minor;
  /** Currencies for which no conversion path exists (excluded from the total). */
  missing: string[];
  perCurrency: Map<string, Minor>;
};

export function computeNetWorth(
  accounts: readonly AccountLite[],
  balances: ReadonlyMap<string, Minor>,
  mainCurrency: string,
  book: RateBook,
  date: string,
): NetWorth {
  const perCurrency = new Map<string, Minor>();
  for (const a of accounts) {
    if (a.archived) continue;
    perCurrency.set(a.currency, (perCurrency.get(a.currency) ?? 0) + (balances.get(a.id) ?? 0));
  }
  let total = 0;
  const missing: string[] = [];
  for (const [currency, amount] of perCurrency) {
    const converted = book.convert(amount, currency, mainCurrency, date);
    if (converted === null) missing.push(currency);
    else total += converted;
  }
  return { total, missing, perCurrency };
}
