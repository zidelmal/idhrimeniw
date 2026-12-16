import { decimalsOf } from './currencies';
import { convertMinor } from './fx';
import type { Minor } from './money';
import type { Feed } from './rate-feed';

/** Rate for 1 `from` in `to` derived from a feed (every pair can be computed from one base). Null if unknown. */
export function crossRate(feed: Feed, from: string, to: string): number | null {
  if (from === to) return 1;
  const pick = (code: string) => (code === feed.base ? 1 : feed.rates[code]);
  const a = pick(from);
  const b = pick(to);
  if (!(a > 0) || !(b > 0)) return null;
  return b / a;
}

/** How the displayed rate was obtained. */
export type RateOrigin = 'online' | 'cached' | 'saved';

/** Converts what the user typed; an empty field means "1 unit", which is what travellers want to see. */
export function convertTyped(minorOrNull: Minor | null, from: string, to: string, rate: number): Minor | null {
  const minor = minorOrNull ?? 10 ** decimalsOf(from);
  try {
    return convertMinor(minor, from, to, rate);
  } catch {
    return null;
  }
}

/** True when two rates differ by more than `tolerance` (relative). */
export function ratesDiffer(a: number, b: number, tolerance = 0.005): boolean {
  return Math.abs(a - b) / Math.max(a, b) > tolerance;
}
