/**
 * Comparisons against the person's own past, done fairly.
 *
 * Two mistakes these replace: dividing 90 days of spending by three even when it
 * held two rent payments (steady rent showed as a 57% spike), and comparing the
 * first week of a month with the whole of the last one ("down 80%, nice").
 */
import { toLocalISODate } from './date';

const ym = (iso) => String(iso).slice(0, 7);

/**
 * Average per category over the last `months` COMPLETE months that have any
 * spending at all. Categories need two of those months to have a baseline.
 * `rows` are { date, category, amount } in one currency.
 */
export function categoryBaselines(rows, { now = new Date(), months = 2 } = {}) {
  const keys = [];
  for (let i = 1; i <= months; i++) keys.push(ym(toLocalISODate(new Date(now.getFullYear(), now.getMonth() - i, 1))));
  const total = {}; const seen = {}; const active = new Set();
  rows.forEach((r) => {
    const k = ym(r.date);
    if (!keys.includes(k)) return;
    active.add(k);
    total[r.category] = (total[r.category] || 0) + r.amount;
    (seen[r.category] = seen[r.category] || new Set()).add(k);
  });
  const out = {};
  Object.keys(total).forEach((cat) => {
    if (seen[cat].size >= Math.min(2, months)) out[cat] = total[cat] / active.size;
  });
  return out;
}

/** Spending from the 1st to the same day of last month. */
export function sameSpanLastMonth(rows, now = new Date()) {
  const start = toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const last = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const end = toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), last)));
  return rows.filter((r) => r.date >= start && r.date <= end).reduce((s, r) => s + r.amount, 0);
}

/** How many calendar months a [start, end) range covers, counting only months
 *  that have begun, for scaling a monthly budget to a longer view. */
export function monthsInRange(startISO, endISO, { now = new Date(), firstActivity = null } = {}) {
  let s = ym(startISO);
  const today = ym(toLocalISODate(now));
  if (firstActivity && ym(firstActivity) > s) s = ym(firstActivity);
  const endDate = new Date(Number(endISO.slice(0, 4)), Number(endISO.slice(5, 7)) - 1, Number(endISO.slice(8, 10)) - 1);
  let e = ym(toLocalISODate(endDate));
  if (e > today) e = today;
  const n = (k) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7));
  return Math.max(1, n(e) - n(s) + 1);
}
