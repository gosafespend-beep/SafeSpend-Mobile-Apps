import { parseAmount } from './amount';
import { toLocalISODate } from './date';

// Transaction-message parser — turns a bank / mobile-money SMS into a draft
// transaction. Heuristic and config-extensible: it recognises M-Pesa (Kenya +
// East Africa), generic mobile-money, and generic bank debit/credit alerts, and
// is intentionally decoupled from *how* the text is obtained (paste, share, and —
// later, subject to platform policy — SMS read). The parser is the reusable core;
// new formats are added here (and can later be served from the backend so a new
// bank's format ships without an app update).

// Currency token → ISO code (order matters: multi-char before single symbols).
const CURRENCY_TOKENS = [
  [/ksh|kes|k\.sh/i, 'KES'], [/tsh|tzs/i, 'TZS'], [/ush|ugx/i, 'UGX'], [/ngn|₦/i, 'NGN'],
  [/zar|\br\b/i, 'ZAR'], [/ghs|gh₵|₵/i, 'GHS'], [/inr|rs\.?|₹/i, 'INR'], [/php|₱/i, 'PHP'],
  [/aed|dhs/i, 'AED'], [/gbp|£/i, 'GBP'], [/eur|€/i, 'EUR'], [/usd|\$/i, 'USD'],
];

// Amount preceded by a currency token, e.g. "Ksh1,500.00", "INR 2,000", "$45.20".
const AMOUNT_RE = /(ksh|kes|tsh|tzs|ush|ugx|ngn|₦|zar|ghs|₵|inr|rs\.?|₹|php|₱|aed|gbp|£|eur|€|usd|\$)\s?(\d(?:[\d.,]*\d)?)/i;

const INCOME_HINTS = /\b(received|credited|credit|deposit(?:ed)?|refund(?:ed)?|reversal|salary)\b/i;
const EXPENSE_HINTS = /\b(sent to|paid to|paid|payment|withdraw(?:n|al)?|bought|debited|debit|purchase|spent|transferred to)\b/i;

function detectCurrency(token) {
  const t = String(token || '').trim();
  for (const [re, code] of CURRENCY_TOKENS) if (re.test(t)) return code;
  return null;
}

function cleanName(s) {
  return String(s || '')
    .replace(/\b(on|for account|for|new|balance|avl|available|a\/c|acct|account)\b.*$/i, '')
    .replace(/\s+\+?\d[\d\s-]{5,}\d\s*$/, '') // trailing phone number
    .replace(/[\s.,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The day a message says it happened, or null. Never in the future or over a year old. */
function detectDate(raw, currency, now) {
  let y; let m; let d;
  let hit = raw.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  if (!hit) {
    hit = raw.match(/\b(\d{1,2})[\s/-]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,/-]*(\d{4}|\d{2})\b/i);
    if (hit) [d, m, y] = [Number(hit[1]), MONTHS.indexOf(hit[2].toLowerCase()) + 1, Number(hit[3])];
  }
  if (!hit) {
    hit = raw.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/);
    if (!hit) return null;
    const [a, b] = [Number(hit[1]), Number(hit[2])];
    // Day first nearly everywhere; US messages put the month first.
    const monthFirst = b > 12 || (a <= 12 && currency === 'USD');
    [d, m, y] = monthFirst ? [b, a, Number(hit[3])] : [a, b, Number(hit[3])];
  }
  if (y < 100) y += 2000;
  const day = new Date(y, m - 1, d);
  if (day.getMonth() !== m - 1 || day.getDate() !== d) return null;
  const age = (now - day) / 864e5;
  return age >= 0 && age < 366 ? toLocalISODate(day) : null;
}

/** "NAIVAS SUPERMARKET" reads as shouting in a list; initials (KPLC) stay. */
const calm = (s) => (s && s === s.toUpperCase() ? s.replace(/[A-Z]+/g, (w) => (/[AEIOUY]/.test(w) ? w[0] + w.slice(1).toLowerCase() : w)) : s);

/**
 * Parse a transaction message. Returns a draft { amount, currency, type,
 * counterparty, note, balance, ref, date } or null if it doesn't look like one.
 */
export function parseTransactionSms(text, { defaultCurrency = 'USD', now = new Date() } = {}) {
  const raw = String(text || '').trim();
  if (raw.length < 8) return null;

  const amountMatch = raw.match(AMOUNT_RE);
  if (!amountMatch) return null;
  const amount = parseAmount(amountMatch[2]);
  if (!amount || amount <= 0) return null;
  const currency = detectCurrency(amountMatch[1]) || defaultCurrency;

  // Type: income unless it clearly reads as an outgoing payment.
  const looksIncome = INCOME_HINTS.test(raw) && !/\b(sent to|paid to|paid|withdraw)\b/i.test(raw);
  const type = looksIncome ? 'income' : 'expense';

  // Counterparty / merchant.
  let counterparty = null;
  if (type === 'expense') {
    const m = raw.match(/(?:paid to|sent to|withdrawn from|payment to|to)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{2,40})/i);
    if (m) counterparty = cleanName(m[1]);
    if (/\bairtime\b/i.test(raw) && (!counterparty || /\bbought\b/i.test(raw))) counterparty = 'Airtime';
    else if (/withdraw/i.test(raw)) counterparty = 'Cash withdrawal';
  } else {
    const m = raw.match(/(?:from)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{2,40})/i);
    if (m) counterparty = cleanName(m[1]);
  }

  counterparty = calm(counterparty);

  // Balance after (optional).
  const balMatch = raw.match(/balance(?:\s+is)?\s*(?:[A-Za-z.$₦₹£€₱₵]{0,5})?\s?([\d,]+(?:\.\d{1,2})?)/i);
  const balance = balMatch ? parseAmount(balMatch[1]) : null;

  // Reference (M-Pesa code at the start, or an explicit Ref/Txn id — word-bounded
  // so it doesn't match the "id" inside words like "paid").
  const refMatch = raw.match(/^([A-Z0-9]{9,12})\b/) || raw.match(/\b(?:ref|txn|transaction\s*id)\b[:\s]+([A-Za-z0-9]+)/i);
  const ref = refMatch ? refMatch[1] : null;

  return {
    amount,
    currency,
    type,
    counterparty: counterparty || null,
    note: counterparty || (type === 'income' ? 'Received' : 'Payment'),
    balance,
    ref,
    date: detectDate(raw, currency, now),
  };
}
