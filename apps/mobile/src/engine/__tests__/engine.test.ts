import { describe, expect, it } from 'vitest';

import { evaluateExpression, formatResult, isExpression } from '../calc';
import { computeBalances, computeNetWorth } from '../balances';
import { decryptBackup, encryptBackup } from '../backup-crypto';
import { parseCsv, toCsv } from '../csv';
import { convertMinor, effectiveRate, RateBook } from '../fx';
import { formatMoney, parseAmount, toDecimalString } from '../money';
import { byCategory, monthlySeries, netWorthSeries, summarize, type StatTx } from '../stats';

describe('money', () => {
  it('parses user input per currency decimals', () => {
    expect(parseAmount('12,50', 'EUR')).toBe(1250);
    expect(parseAmount('1 234,56', 'EUR')).toBe(123456);
    expect(parseAmount('1,234.56', 'USD')).toBe(123456);
    expect(parseAmount('1,234', 'USD')).toBe(123400);
    expect(parseAmount('1.234', 'KWD')).toBe(1234);
    expect(parseAmount('-5', 'JPY')).toBe(-5);
    expect(parseAmount('5.5', 'JPY')).toBeNull();
    expect(parseAmount('abc', 'EUR')).toBeNull();
    expect(parseAmount('', 'EUR')).toBeNull();
    expect(parseAmount('1.234', 'EUR')).toBe(123400);
  });
  it('round-trips to decimal strings', () => {
    expect(toDecimalString(-12345, 'EUR')).toBe('-123.45');
    expect(toDecimalString(5, 'EUR')).toBe('0.05');
    expect(toDecimalString(500, 'JPY')).toBe('500');
    expect(toDecimalString(1234, 'KWD')).toBe('1.234');
  });
  it('formats with Intl', () => {
    expect(formatMoney(123456, 'EUR', 'en-US')).toBe('€1,234.56');
  });
});

describe('fx', () => {
  it('converts across decimals with half-away rounding', () => {
    expect(convertMinor(10000, 'EUR', 'USD', 1.1)).toBe(11000);
    expect(convertMinor(10000, 'EUR', 'JPY', 160.5)).toBe(16050);
    expect(convertMinor(-10000, 'EUR', 'USD', 1.005)).toBe(-10050);
    expect(convertMinor(1, 'EUR', 'EUR', 5)).toBe(1);
  });
  it('rejects invalid rates', () => {
    expect(() => convertMinor(100, 'EUR', 'USD', 0)).toThrow();
  });
  it('computes the effective rate of a transfer', () => {
    expect(effectiveRate(10000, 'EUR', 10850, 'USD')).toBeCloseTo(1.085);
  });
  it('resolves direct, inverse, triangulated and dated rates', () => {
    const book = new RateBook([
      { base: 'EUR', quote: 'USD', rate: 1.1, asOf: '2026-01-01' },
      { base: 'EUR', quote: 'USD', rate: 1.2, asOf: '2026-03-01' },
      { base: 'GBP', quote: 'EUR', rate: 1.15, asOf: '2026-01-01' },
    ]);
    expect(book.get('EUR', 'USD', '2026-02-01')).toBe(1.1);
    expect(book.get('EUR', 'USD', '2026-04-01')).toBe(1.2);
    expect(book.get('USD', 'EUR', '2026-02-01')).toBeCloseTo(1 / 1.1);
    expect(book.get('GBP', 'USD', '2026-02-01')).toBeCloseTo(1.15 * 1.1);
    expect(book.get('EUR', 'AED', '2026-02-01')).toBeNull();
    expect(book.get('EUR', 'EUR', '2026-02-01')).toBe(1);
  });
});

const book = new RateBook([{ base: 'USD', quote: 'EUR', rate: 0.9, asOf: '2026-01-01' }]);

describe('balances', () => {
  const accounts = [
    { id: 'a', currency: 'EUR', openingBalance: 100000 },
    { id: 'b', currency: 'USD', openingBalance: 50000 },
    { id: 'c', currency: 'AED', openingBalance: 1000 },
  ];
  const txs = [
    { accountId: 'a', amount: -2500, date: '2026-02-03' },
    { accountId: 'b', amount: 10000, date: '2026-02-10' },
  ];
  it('computes balances and net worth, flagging currencies without rate', () => {
    const balances = computeBalances(accounts, txs);
    expect(balances.get('a')).toBe(97500);
    expect(balances.get('b')).toBe(60000);
    const nw = computeNetWorth(accounts, balances, 'EUR', book, '2026-03-01');
    expect(nw.total).toBe(97500 + 54000);
    expect(nw.missing).toEqual(['AED']);
  });
  it('supports point-in-time balances', () => {
    expect(computeBalances(accounts, txs, '2026-02-05').get('b')).toBe(50000);
  });
  it('builds a net-worth history', () => {
    const s = netWorthSeries(accounts.slice(0, 2), txs, '2026-02', 2, 'EUR', book);
    expect(s.map((p) => p.total)).toEqual([100000 + 45000, 97500 + 54000]);
  });
});

describe('stats', () => {
  const tx = (o: Partial<StatTx>): StatTx => ({
    accountId: 'a', currency: 'EUR', amount: 0, date: '2026-02-05', kind: 'expense', categoryId: 'food', ...o,
  });
  const txs: StatTx[] = [
    tx({ amount: 300000, kind: 'income', categoryId: 'salary' }),
    tx({ amount: -20000, categoryId: 'food' }),
    tx({ amount: -10000, categoryId: 'fun', currency: 'USD' }),
    tx({ amount: -500, kind: 'fee', categoryId: null }),
    tx({ amount: -50000, kind: 'transfer_out', categoryId: null }),
    tx({ amount: 50000, kind: 'transfer_in', categoryId: null, accountId: 'b' }),
    tx({ amount: -1000, currency: 'AED', categoryId: 'food' }),
  ];
  const range = { from: '2026-02-01', to: '2026-02-28' };
  it('ignores transfers and counts fees as expense; skips unconvertible', () => {
    const s = summarize(txs, range, 'EUR', book);
    expect(s.income).toBe(300000);
    expect(s.expense).toBe(20000 + 9000 + 500);
    expect(s.unconverted).toBe(1);
    expect(s.savingsRate).toBeCloseTo((300000 - 29500) / 300000);
  });
  it('groups by category with shares', () => {
    const c = byCategory(txs, 'expense', range, 'EUR', book);
    expect(c[0]).toMatchObject({ categoryId: 'food', total: 20000 });
    expect(c.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1);
  });
  it('builds monthly series', () => {
    const m = monthlySeries(txs, '2026-02', 3, 'EUR', book);
    expect(m.map((p) => p.month)).toEqual(['2025-12', '2026-01', '2026-02']);
    expect(m[2].net).toBe(300000 - 29500);
  });
});

describe('csv', () => {
  it('round-trips awkward fields', () => {
    const rows = [['date', 'note'], ['2026-01-01', 'a,"b"\nc'], ['x', '']];
    expect(parseCsv(toCsv(rows))).toEqual([['date', 'note'], ['2026-01-01', 'a,"b"\nc'], ['x', '']]);
  });
  it('neutralises formula injection but keeps negative numbers', () => {
    expect(toCsv([['=HYPERLINK("x")', -5, '-abc']])).toContain("'=HYPERLINK");
    expect(toCsv([[-5]])).toBe('-5\r\n');
    expect(toCsv([['-abc']])).toContain("'-abc");
  });
});

describe('backup crypto', () => {
  const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) % 256);
  it('round-trips and rejects wrong passphrase / tampering', () => {
    const file = encryptBackup('{"hello":"monde"}', 'correct horse', rnd);
    expect(decryptBackup(file, 'correct horse')).toBe('{"hello":"monde"}');
    expect(() => decryptBackup(file, 'wrong passphrase')).toThrow();
    const env = JSON.parse(file);
    env.data = env.data.slice(0, -4) + 'AAAA';
    expect(() => decryptBackup(JSON.stringify(env), 'correct horse')).toThrow();
  });
  it('refuses weak passphrases', () => {
    expect(() => encryptBackup('x', 'short', rnd)).toThrow();
  });
});

describe('calculator', () => {
  it('evaluates with precedence, parentheses and unary minus', () => {
    expect(evaluateExpression('2+3*4')).toBe(14);
    expect(evaluateExpression('(2+3)*4')).toBe(20);
    expect(evaluateExpression('-5+2')).toBe(-3);
    expect(evaluateExpression('10÷4')).toBe(2.5);
    expect(evaluateExpression('3×3−1')).toBe(8);
  });
  it('accepts comma decimals and spaces', () => {
    expect(evaluateExpression('12,5 + 7,5')).toBe(20);
  });
  it('rejects invalid input and division by zero', () => {
    for (const bad of ['', '2+', '(2', '2)', 'abc', '5/0', '1..2+']) expect(evaluateExpression(bad)).toBeNull();
  });
  it('detects expressions and formats results', () => {
    expect(isExpression('12,50')).toBe(false);
    expect(isExpression('-12,50')).toBe(false);
    expect(isExpression('12+8')).toBe(true);
    expect(isExpression('3x4')).toBe(true);
    expect(formatResult(20, 2)).toBe('20');
    expect(formatResult(0.1 + 0.2, 2)).toBe('0.3');
    expect(formatResult(2.345, 2)).toBe('2.35');
    expect(formatResult(-7.5, 2)).toBe('-7.5');
    expect(formatResult(1234.5, 0)).toBe('1235');
  });
});
