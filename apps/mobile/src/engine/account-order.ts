import type { Account } from '@/db/types';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * The one order accounts are shown in, everywhere: active before archived, then grouped by currency (A to Z),
 * then by name (A to Z, ignoring case and accents). Ties keep their creation order.
 */
export function sortAccounts<T extends Pick<Account, 'name' | 'currency' | 'archived'>>(accounts: T[]): T[] {
  return accounts
    .map((a, i) => ({ a, i }))
    .sort(
      (x, y) =>
        Number(x.a.archived) - Number(y.a.archived) ||
        collator.compare(x.a.currency, y.a.currency) ||
        collator.compare(x.a.name, y.a.name) ||
        x.i - y.i,
    )
    .map((x) => x.a);
}

/** Consecutive accounts of the same currency, in the order given (use after {@link sortAccounts}). */
export function groupByCurrency<T extends Pick<Account, 'currency'>>(accounts: T[]): { currency: string; accounts: T[] }[] {
  const groups: { currency: string; accounts: T[] }[] = [];
  for (const a of accounts) {
    const last = groups[groups.length - 1];
    if (last && last.currency === a.currency) last.accounts.push(a);
    else groups.push({ currency: a.currency, accounts: [a] });
  }
  return groups;
}
