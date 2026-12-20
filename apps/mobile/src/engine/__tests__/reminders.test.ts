import { describe, expect, it } from 'vitest';

import { cleanReminders, formatTime, freeTime, isValidTime, parseTime, shiftTime, toneOf } from '../reminders';

describe('reminder times', () => {
  it('validates and parses HH:MM', () => {
    expect(isValidTime('08:30')).toBe(true);
    expect(isValidTime('24:00')).toBe(false);
    expect(isValidTime('8:30')).toBe(false);
    expect(parseTime('21:05')).toEqual({ hour: 21, minute: 5 });
  });
  it('formats and wraps around midnight', () => {
    expect(formatTime(7, 5)).toBe('07:05');
    expect(shiftTime('23:50', 20)).toBe('00:10');
    expect(shiftTime('00:05', -10)).toBe('23:55');
  });
  it('speaks differently before noon', () => {
    expect(toneOf('08:30')).toBe('morning');
    expect(toneOf('12:00')).toBe('day');
    expect(toneOf('20:30')).toBe('day');
  });
});

describe('cleanReminders', () => {
  it('is empty when nothing was stored', () => {
    expect(cleanReminders(undefined)).toEqual([]);
  });
  it('drops malformed entries and duplicate times, then sorts', () => {
    const out = cleanReminders([
      { id: 'b', time: '20:30', on: true },
      { id: 'a', time: '08:00', on: false },
      { id: 'dup', time: '20:30', on: true },
      { id: 'bad', time: '25:00', on: true },
      null,
      { time: '10:00', on: true },
    ]);
    expect(out.map((r) => r.id)).toEqual(['a', 'b']);
    expect(out[0].on).toBe(false);
  });
  it('finds a free time for a new reminder', () => {
    expect(freeTime([])).toBe('12:00');
    expect(freeTime([{ id: 'x', time: '12:00', on: true }, { id: 'y', time: '13:00', on: true }])).toBe('14:00');
  });
});
