import { supabase } from './supabase';
import { toLocalISODate } from './date';
import { fetchRates, convert, toUsd } from './fx';

const todayISO = () => toLocalISODate();

/** Advance an ISO date by one frequency step. Month/year steps clamp to the
 *  target month's length instead of overflowing (Jan 31 + 1mo = Feb 28/29, NOT
 *  Mar 2/3 — JS setMonth overflow would permanently drift the anchor day). */
export function advanceDate(dateStr, freq) {
  const d = new Date(dateStr + 'T00:00:00');
  const clampedMonthAdd = (months) => {
    const y = d.getFullYear();
    const m = d.getMonth() + months;
    const day = d.getDate();
    const daysInTarget = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, daysInTarget));
  };
  switch (freq) {
    case 'daily': d.setDate(d.getDate() + 1); return toLocalISODate(d);
    case 'weekly': d.setDate(d.getDate() + 7); return toLocalISODate(d);
    case 'biweekly': d.setDate(d.getDate() + 14); return toLocalISODate(d);
    case 'yearly': return toLocalISODate(clampedMonthAdd(12));
    case 'monthly':
    default: return toLocalISODate(clampedMonthAdd(1));
  }
}

/**
 * The web app used to make a repeating copy of every bill added there. The bill
 * is already counted, and ticking it as paid records the expense, so the copy
 * must not be counted, shown or recorded as well.
 */
export const isBillCopy = (r) => r.type === 'expense' && / \(Bill\)$/.test(r.description || '');

/** The same for a debt's minimum payment, which recording a payment covers. It
 *  still counts as money to come, because the debt itself does not. */
export const isDebtCopy = (r) => r.type === 'expense' && / - Minimum Payment$/.test(r.description || '');

/** The first due date that is not already behind us. What came and went while
 *  an item was paused did not happen, so it carries on from here. */
export function nextDueFromToday(nextDue, frequency, today = todayISO()) {
  let next = String(nextDue).slice(0, 10);
  for (let n = 0; next < today && n < 5000; n++) next = advanceDate(next, frequency);
  return next;
}

/** Moves a due date on. False if something else already did, or it is refused. */
async function moveDueDate(id, from, to, today) {
  const { data, error } = await supabase.from('recurring_transactions')
    .update({ next_due: to, last_processed: today }).eq('id', id).eq('next_due', from).select('id');
  return !error && !!data?.length;
}

/**
 * Creates any recurring transactions that have come due, advancing each row's
 * next_due until it's in the future. Returns the number of transactions created.
 *
 * The due date is moved on before each entry is made, and only if nothing else
 * has moved it. The web app does the same (src/lib/dueRecurring.ts there), so
 * with both open, whichever gets there first enters the item.
 */
export async function processDueRecurring(userId) {
  const today = todayISO();
  const { data: due, error: readError } = await supabase
    .from('recurring_transactions')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .lte('next_due', today);
  const rows = (due || []).filter((r) => !isBillCopy(r) && !isDebtCopy(r));
  if (readError || rows.length === 0) return 0;

  // Historical-FX stamp for auto-posted rows: rates + account currencies fetched
  // once. Offline / missing rate → no stamp (readers fall back to live convert).
  const [{ data: accts }, fx] = await Promise.all([
    supabase.from('accounts').select('id, currency').eq('user_id', userId),
    fetchRates().catch(() => null),
  ]);
  const curOf = {};
  (accts || []).forEach((a) => { curOf[a.id] = a.currency; });
  const stamp = (amt, accId) => {
    if (!fx?.rates) return {};
    const helpers = { convert: (a, f, t) => convert(a, f, t, fx.rates), hasRate: (code) => !code || !!fx.rates[code] };
    const v = toUsd(amt, curOf[accId] || 'USD', helpers);
    return v == null ? {} : { amount_usd: v };
  };

  let created = 0;
  for (const r of rows) {
    let next = r.next_due;
    let guard = 0;
    while (next <= today && guard < 400) {
      const after = advanceDate(next, r.frequency);
      if (!(await moveDueDate(r.id, next, after, today))) break;
      const amt = Number(r.amount || 0);
      const row = r.type === 'income'
        ? { user_id: userId, amount: amt, source: r.category || r.description || 'Recurring', category: r.category || null, account_id: r.account_id, note: r.description || null, date: next, is_recurring: true, ...stamp(amt, r.account_id) }
        : { user_id: userId, amount: amt, category: r.category || r.description || 'Recurring', account_id: r.account_id, note: r.description || null, date: next, is_recurring: true, ...stamp(amt, r.account_id) };
      const { error } = await supabase.from(r.type === 'income' ? 'incomes' : 'expenses').insert(row);
      if (error) {
        await moveDueDate(r.id, after, next, today); // not entered, so still due
        break;
      }
      created += 1;
      next = after;
      guard += 1;
    }
  }
  return created;
}
