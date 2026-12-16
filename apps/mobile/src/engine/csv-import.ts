/** Reads a "My Money" style CSV export: TIME, TYPE, AMOUNT, CATEGORY, ACCOUNT, NOTES. Pure, no I/O. */

export type ImportKind = 'expense' | 'income' | 'transfer';

export type ImportRow = {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM (24h), or '' when the file has no time. */
  time: string;
  kind: ImportKind;
  /** Positive decimal amount as written in the file, currency unknown. */
  amount: string;
  category: string | null;
  account: string;
  /** Destination account, transfers only. */
  toAccount: string | null;
  note: string;
};

export type ParsedImport = {
  rows: ImportRow[];
  ignored: number;
  /** Currency of each account when the file says so (Money Manager backups do, CSV files do not). */
  currencies?: Record<string, string>;
};

/** RFC 4180 style parser: quotes, escaped quotes, CRLF, BOM, and spaces after a closing quote. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let afterQuote = false;
  const endField = () => {
    row.push(afterQuote ? field : field.trim());
    field = '';
    afterQuote = false;
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else field += ch;
    } else if (afterQuote && (ch === ' ' || ch === '\t')) {
      continue;
    } else if (ch === '"' && field.trim() === '' && !afterQuote) {
      quoted = true;
      field = '';
    } else if (ch === delimiter) endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') continue;
    else field += ch;
  }
  if (field !== '' || row.length > 0 || afterQuote) endRow();
  return rows;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  janv: 1, févr: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, août: 8, aout: 8, sept: 9, déc: 12,
};

const p2 = (n: number) => String(n).padStart(2, '0');

/** "Sep 23, 2026 4:17 PM" or "2026-09-23 16:17" → { date, time }. */
export function parseImportDate(s: string): { date: string; time: string } | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s.trim());
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, time: iso[4] ? `${p2(+iso[4])}:${iso[5]}` : '' };
  const m = /^([A-Za-zéûÉ]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?$/i.exec(s.trim());
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase()];
  if (!month) return null;
  let hour = m[4] ? +m[4] : -1;
  if (hour >= 0 && m[6]) {
    const pm = m[6].toUpperCase() === 'PM';
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  return { date: `${m[3]}-${p2(month)}-${p2(+m[2])}`, time: hour >= 0 ? `${p2(hour)}:${m[5]}` : '' };
}

function kindOf(type: string): ImportKind | null {
  const t = type.toLowerCase();
  if (t.includes('transfer') || t.includes('virement') || t.includes('(*)')) return 'transfer';
  if (t.includes('income') || t.includes('revenu') || t.includes('(+)')) return 'income';
  if (t.includes('expense') || t.includes('dépense') || t.includes('depense') || t.includes('(-)')) return 'expense';
  return null;
}

/** "1,234.50" / "1.234,50" / "10.25" → "1234.50" (no sign). Null when not a positive number. */
export function normalizeAmount(raw: string): string | null {
  let s = raw.replace(/[\s  ']/g, '').replace(/^[-+−]/, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = Math.max(lastDot, lastComma);
    s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
  } else if (lastComma >= 0) {
    s = /,\d{3}$/.test(s) && s.indexOf(',') === lastComma && s.length > 4 ? s.replace(',', '') : s.replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s) > 0 ? s : null;
}

export function parseMyMoneyCsv(text: string): ParsedImport {
  const table = parseCsv(text);
  const header = (table[0] ?? []).map((h) => h.trim().toUpperCase());
  const col = (name: string) => header.indexOf(name);
  const iTime = col('TIME');
  const iType = col('TYPE');
  const iAmount = col('AMOUNT');
  const iAccount = col('ACCOUNT');
  if (iTime < 0 || iType < 0 || iAmount < 0 || iAccount < 0) throw new Error('Unrecognized file: expected TIME, TYPE, AMOUNT and ACCOUNT columns');
  const iCategory = col('CATEGORY');
  const iNotes = col('NOTES');

  const rows: ImportRow[] = [];
  let ignored = 0;
  for (const r of table.slice(1)) {
    const when = parseImportDate(r[iTime] ?? '');
    const kind = kindOf(r[iType] ?? '');
    const amount = normalizeAmount(r[iAmount] ?? '');
    const accountCell = (r[iAccount] ?? '').trim();
    if (!when || !kind || !amount || !accountCell) {
      ignored++;
      continue;
    }
    let account = accountCell;
    let toAccount: string | null = null;
    if (kind === 'transfer') {
      const parts = accountCell.split('->').map((p) => p.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0] === parts[1]) {
        ignored++;
        continue;
      }
      [account, toAccount] = parts;
    }
    const cat = iCategory >= 0 ? (r[iCategory] ?? '').trim() : '';
    rows.push({
      date: when.date,
      time: when.time,
      kind,
      amount,
      category: kind === 'transfer' || !cat || /^[-–—\s]+$/.test(cat) ? null : cat,
      account,
      toAccount,
      note: iNotes >= 0 ? (r[iNotes] ?? '').trim() : '',
    });
  }
  return { rows, ignored };
}

/** Account names in order of first appearance, transfer destinations included. */
export function accountNames(rows: readonly ImportRow[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) {
    seen.add(r.account);
    if (r.toAccount) seen.add(r.toAccount);
  }
  return [...seen];
}

/** Category names per kind, in order of first appearance. */
export function categoryNames(rows: readonly ImportRow[]): { name: string; kind: 'expense' | 'income' }[] {
  const seen = new Map<string, { name: string; kind: 'expense' | 'income' }>();
  for (const r of rows) {
    if (r.kind === 'transfer' || !r.category) continue;
    const key = `${r.kind}|${r.category.toLowerCase()}`;
    if (!seen.has(key)) seen.set(key, { name: r.category, kind: r.kind });
  }
  return [...seen.values()];
}
