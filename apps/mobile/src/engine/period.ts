/** Day / week / month / year / all periods, shared by Operations and Statistics. Pure, UTC based. */

export type Granularity = 'day' | 'week' | 'month' | 'year' | 'all';
export type Period = { g: Granularity; /** Any ISO date (YYYY-MM-DD) inside the period. */ anchor: string };
export type DateRange = { from: string; to: string };

const MIN_DATE = '0000-01-01';
const MAX_DATE = '9999-12-31';

const p2 = (n: number) => String(n).padStart(2, '0');
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const toISO = (d: Date) => `${String(d.getUTCFullYear()).padStart(4, '0')}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;

export function addDays(iso: string, n: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

/** Moves to the first day of the month, n months away. */
function addMonthsFirst(iso: string, n: number): string {
  const d = toDate(iso);
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

const mondayOf = (iso: string) => addDays(iso, -((toDate(iso).getUTCDay() + 6) % 7));

export function rangeOf(p: Period): DateRange {
  const d = toDate(p.anchor);
  switch (p.g) {
    case 'day':
      return { from: p.anchor, to: p.anchor };
    case 'week': {
      const from = mondayOf(p.anchor);
      return { from, to: addDays(from, 6) };
    }
    case 'month': {
      const from = toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
      return { from, to: addDays(addMonthsFirst(from, 1), -1) };
    }
    case 'year':
      return { from: `${String(d.getUTCFullYear()).padStart(4, '0')}-01-01`, to: `${String(d.getUTCFullYear()).padStart(4, '0')}-12-31` };
    case 'all':
      return { from: MIN_DATE, to: MAX_DATE };
  }
}

export function shiftPeriod(p: Period, dir: 1 | -1): Period {
  switch (p.g) {
    case 'day': return { g: 'day', anchor: addDays(p.anchor, dir) };
    case 'week': return { g: 'week', anchor: addDays(p.anchor, 7 * dir) };
    case 'month': return { g: 'month', anchor: addMonthsFirst(p.anchor, dir) };
    case 'year': {
      const d = toDate(p.anchor);
      return { g: 'year', anchor: toISO(new Date(Date.UTC(d.getUTCFullYear() + dir, 0, 1))) };
    }
    case 'all': return p;
  }
}

/** The next period may be opened unless it starts after today. */
export function canGoNext(p: Period, today: string): boolean {
  if (p.g === 'all') return false;
  return rangeOf(shiftPeriod(p, 1)).from <= today;
}

export const currentPeriod = (g: Granularity, today: string): Period => ({ g, anchor: today });

/** Switches granularity around the same date, never landing in the future. */
export function changeGranularity(p: Period, g: Granularity, today: string): Period {
  return { g, anchor: p.anchor > today ? today : p.anchor };
}

export const isCurrent = (p: Period, today: string) => p.g === 'all' || (rangeOf(p).from <= today && today <= rangeOf(p).to);

const fmt = (locale: string, o: Intl.DateTimeFormatOptions, iso: string) => new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }).format(toDate(iso));

/** Title of the period ("December 2026", "15 – 21 Dec 2026"). Empty for "all": the caller translates it. */
export function periodLabel(p: Period, locale: string): string {
  switch (p.g) {
    case 'day': return fmt(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }, p.anchor);
    case 'week': {
      const r = rangeOf(p);
      const a = fmt(locale, { day: 'numeric', month: toDate(r.from).getUTCMonth() === toDate(r.to).getUTCMonth() ? undefined : 'short' }, r.from);
      return `${a} – ${fmt(locale, { day: 'numeric', month: 'short', year: 'numeric' }, r.to)}`;
    }
    case 'month': return fmt(locale, { month: 'long', year: 'numeric' }, p.anchor);
    case 'year': return fmt(locale, { year: 'numeric' }, p.anchor);
    case 'all': return '';
  }
}

export type Bucket = DateRange & { key: string; label: string; fullLabel: string };

/** The slices a chart splits the period into: days for a week or month, months for a year, months or years for "all". */
export function buckets(p: Period, earliest: string, today: string, locale: string): Bucket[] {
  const out: Bucket[] = [];
  const r = rangeOf(p);
  if (p.g === 'day') {
    return [{ key: p.anchor, from: p.anchor, to: p.anchor, label: fmt(locale, { day: 'numeric' }, p.anchor), fullLabel: fmt(locale, { day: 'numeric', month: 'short', year: 'numeric' }, p.anchor) }];
  }
  if (p.g === 'week' || p.g === 'month') {
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
      out.push({
        key: d, from: d, to: d,
        label: p.g === 'week' ? fmt(locale, { weekday: 'short' }, d) : fmt(locale, { day: 'numeric' }, d),
        fullLabel: fmt(locale, { weekday: 'short', day: 'numeric', month: 'short' }, d),
      });
    }
    return out;
  }
  const from = p.g === 'year' ? r.from : earliest.slice(0, 7) + '-01';
  const to = p.g === 'year' ? r.to : today;
  const months = (toDate(to).getUTCFullYear() - toDate(from).getUTCFullYear()) * 12 + toDate(to).getUTCMonth() - toDate(from).getUTCMonth() + 1;
  if (p.g === 'all' && months > 36) {
    for (let y = toDate(from).getUTCFullYear(); y <= toDate(to).getUTCFullYear(); y++) {
      const f = `${y}-01-01`;
      out.push({ key: String(y), from: f, to: `${y}-12-31`, label: String(y), fullLabel: String(y) });
    }
    return out;
  }
  for (let i = 0; i < Math.max(1, months); i++) {
    const f = addMonthsFirst(from, i);
    out.push({
      key: f.slice(0, 7), from: f, to: addDays(addMonthsFirst(f, 1), -1),
      label: fmt(locale, { month: 'short' }, f), fullLabel: fmt(locale, { month: 'long', year: 'numeric' }, f),
    });
  }
  return out;
}
