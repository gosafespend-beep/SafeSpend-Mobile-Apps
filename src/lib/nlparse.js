import { parseAmount } from './amount';
import { toLocalISODate } from './date';

// Lightweight natural-language transaction parser for quick-add.
// "coffee 4.50" / "lunch 12 yesterday" / "5000 salary" → { amount, type, note, date }.
// Purely client-side heuristic — no network, works offline.

const INCOME_WORDS = /\b(income|salary|wages|paycheck|payslip|refund|received|deposit|bonus|dividend|dividends|interest|earned|got paid)\b/i;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SYMBOL = '[$£€¥₦₹₱₩]|\\b(?:ksh|kes|usd|eur|gbp|ngn|tzs|ugx|zar)\\b\\.?';

const shift = (now, days) => toLocalISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));

/** A day named in the text, always today or before it, and the text without it. */
function takeDay(text, now) {
  const found = (re, days) => {
    const m = text.match(re);
    return m ? { date: shift(now, days(m)), rest: text.replace(m[0], ' ') } : null;
  };
  return found(/\b(\d{1,2}) days? ago\b/i, (m) => Number(m[1]))
    || found(/\bday before yesterday\b/i, () => 2)
    || found(/\byesterday\b/i, () => 1)
    || found(/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i, () => 0)
    || found(new RegExp(`\\b(?:(?:on|last) )?(${DAYS.join('|')})\\b`, 'i'), (m) => (now.getDay() - DAYS.indexOf(m[1].toLowerCase()) + 7) % 7 || 7)
    || { date: null, rest: text };
}

/** The number that is the price: one with a currency, else with cents, else the biggest. */
function takeAmount(text) {
  const num = '\\d(?:[\\d.,]*\\d)?';
  const all = [...text.matchAll(new RegExp(`(${SYMBOL})?\\s*(${num})(k\\b)?(?:\\s*(${SYMBOL})(?!\\s*\\d))?`, 'gi'))]
    .map((m) => ({ whole: m[0], value: parseAmount(m[2]) * (m[3] ? 1000 : 1), marked: !!(m[1] || m[4]), cents: /[.,]\d{1,2}$/.test(m[2]) }))
    .filter((m) => m.value > 0);
  if (!all.length) return null;
  return all.sort((a, b) => (b.marked - a.marked) || (b.cents - a.cents) || (b.value - a.value))[0];
}

export function parseNaturalLanguage(text, now = new Date()) {
  const raw = String(text || '').trim();
  const { date, rest } = takeDay(raw, now);
  const found = takeAmount(rest);
  if (!found) return null;

  // Note = the text with the amount, the day and common filler words removed.
  let note = rest
    .replace(found.whole, ' ')
    .replace(/\b(spent|paid|for|on|of|the|a|an|got|received|income|expense)\b/gi, ' ')
    .replace(/[$£€¥₦₹₱₩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Title-case the first word for a tidy note.
  if (note) note = note.charAt(0).toUpperCase() + note.slice(1);

  return { amount: found.value, type: INCOME_WORDS.test(raw) ? 'income' : 'expense', note, date };
}

// Everyday words whose category is not in doubt. Only used when this person has
// not already shown us what they call it.
const COMMON = {
  'Dining Out': 'lunch dinner breakfast brunch coffee cafe restaurant pizza burger takeaway takeout kfc mcdonalds starbucks java',
  'Food & Groceries': 'groceries grocery supermarket milk bread vegetables fruit naivas carrefour quickmart walmart tesco aldi lidl',
  Transport: 'uber bolt taxi matatu bus train fuel petrol gas parking fare lyft toll shell totalenergies',
  'Rent/Mortgage': 'rent mortgage',
  Utilities: 'electricity water kplc garbage',
  'Phone/Internet': 'airtime data wifi internet safaricom airtel broadband',
  Healthcare: 'pharmacy doctor hospital clinic dentist medicine chemist',
  Entertainment: 'cinema movie movies concert',
  Subscriptions: 'netflix spotify showmax dstv youtube',
  'Personal Care': 'haircut barber salon',
  Education: 'tuition textbook',
  'Gifts & Donations': 'gift donation tithe offering',
};
const CATEGORY_OF = {};
Object.entries(COMMON).forEach(([name, words]) => words.split(' ').forEach((w) => { CATEGORY_OF[w] = name; }));

/** The standard category for an everyday word in `note`, or null when unsure. */
export function commonCategory(note) {
  const hits = new Set(String(note || '').toLowerCase().split(/[^a-z]+/).map((w) => CATEGORY_OF[w]).filter(Boolean));
  return hits.size === 1 ? [...hits][0] : null;
}
