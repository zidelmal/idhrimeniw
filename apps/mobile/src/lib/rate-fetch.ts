import { parseCurrencyApi, parseExchangeRateApi, type Feed } from '@/engine/rate-feed';

/**
 * Free, key-less exchange-rate sources, tried in order. Only the base currency code travels in the URL.
 *  1+2. fawazahmed0/currency-api (jsDelivr CDN, then its Cloudflare mirror): ~340 currencies, daily.
 *  3.   ExchangeRate-API open endpoint: ~160 currencies, daily (attribution required, see the rates screen).
 * All of them publish indicative official rates.
 */
const TIMEOUT_MS = 8000;

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Latest rates against `base`, or null when every source failed (offline, unsupported base…). */
export async function fetchFeed(base: string, signal?: AbortSignal): Promise<Feed | null> {
  const code = base.toLowerCase();
  if (!/^[a-z]{3}$/.test(code)) return null;
  const sources: [string, (j: unknown) => Feed | null][] = [
    [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${code}.json`, (j) => parseCurrencyApi(j, code)],
    [`https://latest.currency-api.pages.dev/v1/currencies/${code}.json`, (j) => parseCurrencyApi(j, code)],
    [`https://open.er-api.com/v6/latest/${code.toUpperCase()}`, (j) => parseExchangeRateApi(j, code)],
  ];
  for (const [url, parse] of sources) {
    const feed = parse(await getJson(url, signal));
    if (feed) return feed;
  }
  return null;
}

/** One pair, for the "suggest today's rate" buttons. Null when unavailable. */
export async function fetchRate(base: string, quote: string, signal?: AbortSignal): Promise<number | null> {
  const feed = await fetchFeed(base, signal);
  return feed?.rates[quote.toUpperCase()] ?? null;
}
