import { decimalsOf } from './currencies';
import { assertMinor, roundHalfAwayFromZero, type Minor } from './money';

/** One stored exchange rate: 1 `base` = `rate` `quote`. `asOf` is an ISO date (YYYY-MM-DD). */
export type FxRate = { base: string; quote: string; rate: number; asOf: string };

/** Convert minor units between currencies with an explicit rate (1 from = rate to). */
export function convertMinor(amount: Minor, from: string, to: string, rate: number): Minor {
  assertMinor(amount);
  if (!(rate > 0) || !Number.isFinite(rate)) throw new Error(`Invalid rate: ${rate}`);
  if (from === to) return amount;
  const major = amount / 10 ** decimalsOf(from);
  return assertMinor(roundHalfAwayFromZero(major * rate * 10 ** decimalsOf(to)));
}

/**
 * Effective rate of a transfer: how many `to` units were received for 1 `from` unit sent.
 * Both amounts are positive minor units.
 */
export function effectiveRate(sent: Minor, from: string, received: Minor, to: string): number {
  if (sent <= 0 || received <= 0) throw new Error('Amounts must be positive');
  return received / 10 ** decimalsOf(to) / (sent / 10 ** decimalsOf(from));
}

/**
 * Resolves the rate between two currencies at a date from a set of stored rates.
 * Order: direct → inverse → triangulation through a common currency.
 * Uses the most recent rate on or before the date; if none, the earliest later one.
 */
export class RateBook {
  private pairs = new Map<string, FxRate[]>();

  constructor(rates: readonly FxRate[]) {
    for (const r of rates) {
      if (!(r.rate > 0)) continue;
      const key = `${r.base}>${r.quote}`;
      const list = this.pairs.get(key) ?? [];
      list.push(r);
      this.pairs.set(key, list);
    }
    for (const list of this.pairs.values()) list.sort((a, b) => a.asOf.localeCompare(b.asOf));
  }

  private pick(key: string, date: string): number | null {
    const list = this.pairs.get(key);
    if (!list?.length) return null;
    let best: FxRate | null = null;
    for (const r of list) {
      if (r.asOf <= date) best = r;
      else break;
    }
    return (best ?? list[0]).rate;
  }

  private direct(from: string, to: string, date: string): number | null {
    const d = this.pick(`${from}>${to}`, date);
    if (d !== null) return d;
    const inv = this.pick(`${to}>${from}`, date);
    return inv !== null ? 1 / inv : null;
  }

  /** Rate such that 1 `from` = result `to`, or null when unknown. */
  get(from: string, to: string, date: string): number | null {
    if (from === to) return 1;
    const direct = this.direct(from, to, date);
    if (direct !== null) return direct;
    const currencies = new Set<string>();
    for (const key of this.pairs.keys()) {
      const [b, q] = key.split('>');
      currencies.add(b);
      currencies.add(q);
    }
    for (const pivot of currencies) {
      if (pivot === from || pivot === to) continue;
      const a = this.direct(from, pivot, date);
      const b = this.direct(pivot, to, date);
      if (a !== null && b !== null) return a * b;
    }
    return null;
  }

  /** Convert an amount; returns null when no rate path exists. */
  convert(amount: Minor, from: string, to: string, date: string): Minor | null {
    const rate = this.get(from, to, date);
    return rate === null ? null : convertMinor(amount, from, to, rate);
  }
}
