/**
 * Reading a bank file: its rows, its columns and its dates.
 *
 * Nothing here touches the phone or the server, so it is all tested directly.
 */
import { toLocalISODate } from './date';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/** Rows of a CSV. A quoted field may hold commas, quotes and line breaks. */
export function parseCsv(text) {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const first = s.split(/\r?\n/).find((l) => l.trim()) || '';
  // Where a comma is the decimal point, files are separated by semicolons.
  const mark = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const endField = () => { row.push(cur.trim()); cur = ''; };
  const endRow = () => { endField(); if (row.some((x) => x)) rows.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (s[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cur.trim()) { quoted = true; cur = ''; }
    else if (ch === mark) endField();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; endRow(); }
    else cur += ch;
  }
  endRow();
  return rows;
}

const NAMES = {
  date: ['date', 'transactiondate', 'posteddate', 'postingdate', 'bookingdate', 'completiontime', 'transactiontime', 'datetime', 'valuedate'],
  amount: ['amount', 'transactionamount', 'value'],
  type: ['type', 'transactiontype', 'drcr', 'crdr'],
  category: ['category', 'source'],
  note: ['note', 'description', 'memo', 'details', 'narration', 'narrative', 'particulars', 'transactiondetails', 'payee', 'reference'],
  debit: ['debit', 'debits', 'debitamount', 'withdrawal', 'withdrawals', 'withdrawn', 'moneyout', 'paidout'],
  credit: ['credit', 'credits', 'creditamount', 'deposit', 'deposits', 'moneyin', 'paidin'],
};

/** Which column holds what, from the headings; -1 where there is none. */
export function autoMapColumns(headers) {
  const have = headers.map(norm);
  const out = {};
  for (const [field, names] of Object.entries(NAMES)) {
    out[field] = -1;
    for (const n of names) { const at = have.indexOf(n); if (at >= 0) { out[field] = at; break; } }
  }
  return out;
}

/** Banks put the name, the period and so on above the table. Skip to its headings. */
export function fromHeadings(rows) {
  const at = rows.slice(0, 40).findIndex((r) => {
    const m = autoMapColumns(r);
    return m.date >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0);
  });
  return at > 0 ? rows.slice(at) : rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBERS = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4}|\d{2})(?!\d)/;

const isoOf = (y, m, d) => {
  const year = y < 100 ? 2000 + y : y;
  const dt = new Date(year, m - 1, d);
  return dt.getMonth() === m - 1 && dt.getDate() === d ? toLocalISODate(dt) : null;
};

/**
 * Is 05/12 the fifth of December? The whole file answers, not one row: a
 * number over 12 can only be a day. When nothing settles it, `fallback` does.
 */
export function isDayFirst(values, fallback = true) {
  let day = 0;
  let month = 0;
  for (const v of values) {
    const m = String(v ?? '').trim().match(NUMBERS);
    if (!m) continue;
    if (+m[1] > 12) day += 1; else if (+m[2] > 12) month += 1;
  }
  return day === month ? fallback : day > month;
}

/** A date as any bank writes it, with or without a time, as YYYY-MM-DD; or null. */
export function readDate(value, dayFirst = true) {
  const s = String(value ?? '').trim();
  let m = s.match(/^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?!\d)/) || s.match(/^(20\d{2})(\d{2})(\d{2})$/);
  if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = s.match(NUMBERS);
  // A row that can only be read the other way round is read that way.
  if (m) return dayFirst ? isoOf(+m[3], +m[2], +m[1]) || isoOf(+m[3], +m[1], +m[2]) : isoOf(+m[3], +m[1], +m[2]) || isoOf(+m[3], +m[2], +m[1]);
  const words = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*[,.]?\s+/i, '');
  m = words.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/]*([a-z]{3})[a-z]*[.,]?[\s\-/]*(\d{4}|\d{2})(?!\d)/i);
  if (m) return isoOf(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = words.match(/^([a-z]{3})[a-z]*[.]?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i);
  if (m) return isoOf(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return null;
}

const sign = (accountId, type, date, amount) => `${accountId || ''}|${type}|${String(date).slice(0, 10)}|${Math.round(Number(amount || 0) * 100)}`;

/**
 * Leaves out what is already there, so importing a file twice, or two
 * statements that overlap, counts nothing twice. It goes by how many: two bus
 * fares of the same price on one day are both kept unless both are in already.
 * The note is left out of it, since a bank words things differently. The web
 * app has the same rule in src/lib/importRows.ts.
 */
export function onlyNew(rows, accountId, { expenses = [], incomes = [] }) {
  const have = new Map();
  const count = (type) => (r) => { const k = sign(r.account_id, type, r.date, r.amount); have.set(k, (have.get(k) || 0) + 1); };
  expenses.forEach(count('expense'));
  incomes.forEach(count('income'));
  const fresh = rows.filter((r) => {
    const k = sign(accountId, r.type, r.date, r.amount);
    const left = have.get(k) || 0;
    if (left) have.set(k, left - 1);
    return !left;
  });
  return { fresh, skipped: rows.length - fresh.length };
}
