/**
 * Optional, user-triggered rate suggestion from the free Frankfurter API (ECB reference rates,
 * no key, no account). Only the two currency codes are sent. Returns null on any failure.
 * Not every currency is covered; manual entry always works.
 */
export async function fetchRate(base: string, quote: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(quote)}`, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { rates?: Record<string, number> };
    const rate = json.rates?.[quote];
    return typeof rate === 'number' && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}
