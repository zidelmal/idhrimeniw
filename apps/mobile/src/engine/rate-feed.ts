/**
 * Pure logic for the optional "update rates online" feature: parsing provider payloads, deciding which
 * pairs to refresh (never the ones the user set by hand) and building the rows to store. No I/O here.
 */

export type Feed = {
  /** Currency the rates are expressed against: 1 `base` = `rates[code]` units of `code`. */
  base: string;
  /** Date the provider says the rates are for (YYYY-MM-DD, UTC). */
  date: string;
  rates: Record<string, number>;
};

export type StoredRate = { base: string; quote: string; asOf: string; source: 'manual' | 'api' | 'transfer' };

export type ApiRate = { base: string; quote: string; rate: number; asOf: string; source: 'api' };

const isRate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

function cleanRates(raw: unknown, upper: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (isRate(v)) out[upper ? k.toUpperCase() : k] = v;
    }
  }
  return out;
}

/** fawazahmed0/currency-api: `{ date, <base lowercase>: { <code lowercase>: rate } }`. */
export function parseCurrencyApi(json: unknown, base: string): Feed | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Record<string, unknown>;
  const rates = cleanRates(j[base.toLowerCase()], true);
  if (!isDate(j.date) || Object.keys(rates).length === 0) return null;
  return { base: base.toUpperCase(), date: j.date, rates };
}

/** ExchangeRate-API open endpoint: `{ result, base_code, time_last_update_unix, rates }`. */
export function parseExchangeRateApi(json: unknown, base: string): Feed | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Record<string, unknown>;
  if (j.result !== 'success' || String(j.base_code).toUpperCase() !== base.toUpperCase()) return null;
  const rates = cleanRates(j.rates, true);
  const ts = j.time_last_update_unix;
  if (typeof ts !== 'number' || Object.keys(rates).length === 0) return null;
  return { base: base.toUpperCase(), date: new Date(ts * 1000).toISOString().slice(0, 10), rates };
}

export type RefreshPlan = {
  /** Currencies to fetch against the main currency. */
  quotes: string[];
  /** Currencies skipped because the user's own (manual or transfer) rate is the latest for the pair. */
  keptManual: string[];
};

/**
 * Which currencies to refresh: those used by accounts (other than the main one) whose most recent stored
 * rate is online-sourced or missing. A pair the user set by hand, or got from a real transfer, is left
 * alone until they delete it, so an indicative official rate never silently replaces their own.
 */
export function planRefresh(main: string, used: Iterable<string>, stored: readonly StoredRate[]): RefreshPlan {
  const quotes: string[] = [];
  const keptManual: string[] = [];
  for (const code of new Set(used)) {
    if (code === main) continue;
    let latest: StoredRate | null = null;
    for (const r of stored) {
      const sameOrInverse = (r.base === main && r.quote === code) || (r.base === code && r.quote === main);
      if (!sameOrInverse) continue;
      if (!latest || r.asOf > latest.asOf || (r.asOf === latest.asOf && r.source !== 'api')) latest = r;
    }
    if (latest && latest.source !== 'api') keptManual.push(code);
    else quotes.push(code);
  }
  return { quotes: quotes.sort(), keptManual: keptManual.sort() };
}

/** Rows to store for the requested quotes, plus the ones the provider does not know. */
export function buildApiRates(feed: Feed, quotes: readonly string[], today: string): { rows: ApiRate[]; unavailable: string[] } {
  const rows: ApiRate[] = [];
  const unavailable: string[] = [];
  // Never date a rate in the future (providers can be a day ahead in UTC).
  const asOf = feed.date > today ? today : feed.date;
  for (const q of quotes) {
    const rate = feed.rates[q];
    if (!isRate(rate) || q === feed.base) unavailable.push(q);
    else rows.push({ base: feed.base, quote: q, rate: Number(rate.toPrecision(10)), asOf, source: 'api' });
  }
  return { rows, unavailable };
}

/** True when the last successful update is missing or older than `maxAgeHours`. */
export function isStale(fetchedAt: string | null, now: Date, maxAgeHours = 12): boolean {
  if (!fetchedAt) return true;
  const t = Date.parse(fetchedAt);
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t >= maxAgeHours * 3_600_000;
}
