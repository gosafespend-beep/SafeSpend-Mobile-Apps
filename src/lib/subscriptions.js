/**
 * Payments that look like a subscription: the same merchant, about the same
 * amount, about once a month. Worked out on the phone from the last few months.
 */
import { merchantKey } from './merchantRules';
import { parseLocalDate } from './date';

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Spending that repeats every month without being a subscription. */
const NOT_ONE = new Set(['Bills', 'Debt payment']);

/**
 * `expenses` are { amount, native, currency, label, category, date, accountId,
 * isRecurring }, with `amount` in the display currency. `tracked` are names of
 * bills and repeating items that already exist, which are left out.
 */
export function findSubscriptions(expenses, tracked = [], now = new Date()) {
  const known = new Set(tracked.map(merchantKey).filter(Boolean));
  const groups = {};
  expenses.forEach((e) => {
    if (e.isRecurring || NOT_ONE.has(e.category)) return;
    const k = merchantKey(e.label);
    // A row with no note is only known by its category, which says nothing
    // about who was paid.
    if (!k || known.has(k) || e.label === e.category) return;
    (groups[k] = groups[k] || []).push(e);
  });
  const out = [];
  Object.entries(groups).forEach(([key, list]) => {
    if (list.length < 2) return;
    const rows = [...list].sort((a, b) => (a.date < b.date ? -1 : 1));
    const amounts = rows.map((r) => r.amount);
    const typical = median(amounts);
    if (typical <= 0 || !amounts.every((a) => Math.abs(a - typical) <= typical * 0.2)) return;
    const gaps = rows.slice(1).map((r, i) => (parseLocalDate(r.date) - parseLocalDate(rows[i].date)) / 86400000);
    if (!gaps.every((g) => g >= 20 && g <= 40)) return;
    const last = rows[rows.length - 1];
    // Nothing for longer than a month and a half: it has stopped.
    if ((now - parseLocalDate(last.date)) / 86400000 > 45) return;
    // Two higher charges in a row; one odd month is not a price rise.
    const first = amounts[0];
    const hiked = amounts.length >= 3 && amounts.slice(-2).every((a) => a > first * 1.1);
    out.push({
      key, name: last.label, amount: typical, nativeAmount: last.native, currency: last.currency,
      category: last.category, accountId: last.accountId, lastDate: last.date, count: rows.length,
      priceHike: hiked ? { from: first, to: last.amount, pct: Math.round(((last.amount - first) / first) * 100) } : null,
    });
  });
  return out.sort((a, b) => b.amount - a.amount);
}
