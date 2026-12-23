/**
 * Reading amounts a person typed.
 *
 * Every form used to strip everything except digits and dots, so "4,50" (how
 * most of Europe, Brazil and much of Africa writes it) was saved as 450, and
 * "1.234,56" as 1.23. A wrong amount that looks saved is the worst thing a
 * money app can do, so all typed or imported amounts go through here.
 */

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/g;

/**
 * Which character is the decimal point in this string, or null for "none".
 *
 * Both present: the last one is the decimal, the other is grouping.
 * One kind, more than once: grouping ("1,234,567").
 * One kind, once: grouping only when it really looks like it, i.e. one to three
 * leading digits (not a lone 0) and exactly three digits after ("1,234").
 */
function decimalMark(s) {
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot > -1 && lastComma > -1) return lastDot > lastComma ? '.' : ',';
  const mark = lastDot > -1 ? '.' : lastComma > -1 ? ',' : null;
  if (!mark) return null;
  if (s.indexOf(mark) !== s.lastIndexOf(mark)) return null;
  const [whole, frac] = s.split(mark);
  if (/^[1-9]\d{0,2}$/.test(whole) && frac.length === 3) return null;
  return mark;
}

/**
 * Parse a typed amount to a number. Returns 0 when there is no number in it.
 * `allowNegative` keeps a leading minus (or accounting brackets).
 */
export function parseAmount(input, { allowNegative = false } = {}) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return 0;
    return allowNegative ? input : Math.abs(input);
  }
  const raw = String(input ?? '')
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/\u066B/g, '.') // Arabic decimal separator
    .replace(/\u066C/g, ',') // Arabic thousands separator
    .trim();
  const negative = /^\D*[-\u2212]\s*\D*\d/.test(raw) || /^\s*\(.*\)\s*$/.test(raw);
  // Trim marks left over from symbols such as "Rs." or a trailing full stop.
  const s = raw.replace(/[^0-9.,]/g, '').replace(/^[.,]+(?=\d{3,})/, '').replace(/[.,]+$/, '');
  if (!/\d/.test(s)) return 0;
  const mark = decimalMark(s);
  let normal;
  if (!mark) normal = s.replace(/[.,]/g, '');
  else {
    const at = s.lastIndexOf(mark);
    normal = `${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1).replace(/[.,]/g, '')}`;
  }
  const n = parseFloat(normal);
  if (!Number.isFinite(n)) return 0;
  return negative && allowNegative ? -n : n;
}

/** Percentages and rates: a single separator is always the decimal ("3.125"). */
export function parseRate(input) {
  const s = String(input ?? '').replace(/[^0-9.,]/g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/** Round to whole minor units, so converted amounts never save long fractions. */
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** A stored amount as editable text: 1200 -> "1200", 12.5 -> "12.50". */
export function amountToInput(n) {
  const v = Number(n);
  if (n === null || n === undefined || n === '' || !Number.isFinite(v)) return '';
  const r = round2(v);
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

/**
 * One keystroke in the onboarding amount box, which shows its own grouping
 * commas. A comma just typed at the end is the person's decimal point; every
 * other comma is ours. Returns the clean value, or null to reject the edit.
 */
export function nextTypedAmount(text) {
  const t = String(text ?? '');
  let raw;
  if (/,$/.test(t) && !t.includes('.')) raw = `${t.slice(0, -1).replace(/,/g, '')}.`;
  else if (/,/.test(t) && !/^\d{1,3}(,\d{0,3})*(\.\d*)?$/.test(t)) raw = String(parseAmount(t) || '');
  else raw = t.replace(/,/g, '');
  if (raw === '.') raw = '0.';
  return raw === '' || /^\d*\.?\d{0,2}$/.test(raw) ? raw : null;
}
