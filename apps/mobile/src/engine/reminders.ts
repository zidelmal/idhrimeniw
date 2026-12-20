/** A daily reminder to record the day's money. `time` is local, 24 h, "HH:MM". */
export type Reminder = { id: string; time: string; on: boolean };

/** Which wording a reminder gets: a look back in the morning, a look at today otherwise. */
export type ReminderTone = 'morning' | 'day';

/** Offered as a one-tap starting point; reminders are off until the user asks for them. */
export const PRESET_REMINDERS: Reminder[] = [
  { id: 'morning', time: '08:30', on: true },
  { id: 'evening', time: '20:30', on: true },
];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const isValidTime = (s: string): boolean => TIME.test(s);

export function parseTime(s: string): { hour: number; minute: number } {
  const m = TIME.exec(s);
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : { hour: 20, minute: 30 };
}

export const formatTime = (hour: number, minute: number): string =>
  `${String(((hour % 24) + 24) % 24).padStart(2, '0')}:${String(((minute % 60) + 60) % 60).padStart(2, '0')}`;

/** Shifts a time by whole minutes, wrapping around midnight. */
export function shiftTime(s: string, minutes: number): string {
  const { hour, minute } = parseTime(s);
  const total = (((hour * 60 + minute + minutes) % 1440) + 1440) % 1440;
  return formatTime(Math.floor(total / 60), total % 60);
}

export const toneOf = (time: string): ReminderTone => (parseTime(time).hour < 12 ? 'morning' : 'day');

/** Drops malformed entries and duplicate times, and sorts by time. Stored settings can come from a restored backup. */
export function cleanReminders(input: unknown): Reminder[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Reminder[] = [];
  for (const r of input as Partial<Reminder>[]) {
    if (!r || typeof r.id !== 'string' || typeof r.time !== 'string' || !isValidTime(r.time) || seen.has(r.time)) continue;
    seen.add(r.time);
    out.push({ id: r.id, time: r.time, on: r.on === true });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** A time not used yet, starting from `from` and moving forward by an hour, so "add" never creates a duplicate. */
export function freeTime(existing: Reminder[], from = '12:00'): string {
  const used = new Set(existing.map((r) => r.time));
  let t = from;
  for (let i = 0; i < 24 && used.has(t); i++) t = shiftTime(t, 60);
  return t;
}
