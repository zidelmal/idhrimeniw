/** Lower-case without accents, so "gyneco" finds "gynéco". */
export const normalize = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every word of the query must appear somewhere in the fields (order and field do not matter). */
export function matchesQuery(fields: readonly string[], query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalize(fields.join(' \n '));
  return words.every((w) => haystack.includes(w));
}

/** The amount written the ways people type it: 10.25, 10,25, with and without trailing zeros. */
export function amountForms(minor: number, decimals: number): string[] {
  const v = Math.abs(minor) / 10 ** decimals;
  const fixed = v.toFixed(decimals);
  const trimmed = String(Number(fixed));
  return [fixed, trimmed, fixed.replace('.', ','), trimmed.replace('.', ',')];
}
