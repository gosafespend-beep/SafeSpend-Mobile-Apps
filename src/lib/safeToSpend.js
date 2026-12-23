/**
 * Gathers and converts everything Safe to Spend needs. Home and the background
 * alerts both use this, so an alert can never quote a different number from the
 * one on screen.
 */
import { supabase } from './supabase';
import { toLocalISODate, daysUntil } from './date';
import { computeBalances } from './balances';
import { computeAvailableToSpend } from './available';
import { isBillCopy } from './recurring';
import { allRows } from './query';

/** Spending that is counted as a commitment elsewhere, so not "everyday" pace. */
const COMMITTED_CATEGORIES = new Set(['Bills', 'Debt payment']);
const PACE_DAYS = 90;
const MIN_PACE_DAYS = 14;

/** The reads. Pass the result, in order, to assembleSafeToSpend. */
export function safeToSpendQueries(userId, now = new Date()) {
  const month = now.getMonth();
  const year = now.getFullYear();
  const monthStart = toLocalISODate(new Date(year, month, 1));
  // Far enough back for the pace window and for two whole months of baselines.
  const paceStart = toLocalISODate(new Date(year, month, now.getDate() - PACE_DAYS));
  const twoMonths = toLocalISODate(new Date(year, month - 2, 1));
  const trailingStart = paceStart < twoMonths ? paceStart : twoMonths;
  return [
    supabase.from('accounts').select('id, name, initial_balance, type, is_active, currency').eq('user_id', userId),
    allRows(() => supabase.from('expenses').select('account_id, amount').eq('user_id', userId)),
    allRows(() => supabase.from('incomes').select('account_id, amount').eq('user_id', userId)),
    allRows(() => supabase.from('transfers').select('from_account_id, to_account_id, amount, to_amount').eq('user_id', userId)),
    supabase.from('bills').select('id, name, amount, currency, due_day, is_active, created_at').eq('user_id', userId),
    supabase.from('bill_statuses').select('bill_id, is_paid').eq('user_id', userId).eq('month', month).eq('year', year),
    supabase.from('savings_goals').select('id, name, target_amount, current_amount, initial_amount, currency, deadline, linked_account_id').eq('user_id', userId),
    supabase.from('goal_contributions').select('goal_id, amount') /* currency-safe: denominated in the goal's currency, converted below */.eq('user_id', userId).gte('date', monthStart),
    supabase.from('recurring_transactions').select('type, amount, next_due, frequency, is_active, description, category, account_id').eq('user_id', userId),
    supabase.from('debts').select('name, minimum_payment, currency, linked_credit_account_id').eq('user_id', userId).eq('is_active', true),
    allRows(() => supabase.from('expenses').select('id, amount, category, note, date, account_id, created_at, is_recurring').eq('user_id', userId).gte('date', trailingStart)),
  ];
}

/** Average everyday spending per day; 0 until there is enough to go on. */
export function everydayPace(rows, toDisplay, now = new Date()) {
  const from = toLocalISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - PACE_DAYS));
  const today = toLocalISODate(now);
  const trail = rows.filter((e) => e.date >= from && e.date <= today);
  if (!trail.length) return 0;
  const first = trail.reduce((m, e) => (e.date < m ? e.date : m), trail[0].date);
  const days = Math.min(PACE_DAYS, -daysUntil(first, now) + 1);
  if (days < MIN_PACE_DAYS) return 0;
  const total = trail
    .filter((e) => !e.is_recurring && !COMMITTED_CATEGORIES.has(e.category))
    .reduce((s, e) => s + toDisplay(e), 0);
  return total / days;
}

export function assembleSafeToSpend(results, { convert = (a) => a, currency = 'USD', now = new Date() } = {}) {
  const [accRes, expRes, incRes, xferRes, billRes, statusRes, goalRes, contribRes, recRes, debtRes, trailRes] = results;
  const accounts = accRes.data || [];
  const byId = {};
  accounts.forEach((a) => { byId[a.id] = a; });
  const rowCvt = (amount, cur) => convert(Number(amount || 0), cur || currency, currency);
  const acctCvt = (amount, accId) => rowCvt(amount, byId[accId]?.currency);

  const balances = computeBalances(accounts, expRes.data || [], incRes.data || [], xferRes.data || [], { convert, displayCurrency: currency });

  // A card that is also tracked as a debt is being paid down over time, so only
  // its minimum payment is due now. Any other card balance counts in full.
  const minByCard = {};
  (debtRes.data || []).forEach((d) => {
    if (d.linked_credit_account_id) minByCard[d.linked_credit_account_id] = rowCvt(d.minimum_payment, d.currency);
  });
  const cards = balances.list.filter((a) => a.credit && a.isActive).map((a) => {
    const owed = Math.max(0, rowCvt(a.balance, a.currency));
    const min = minByCard[a.id];
    return { name: a.name, amount: min == null ? owed : Math.min(owed, min), note: min == null ? null : 'minimum payment' };
  });

  const addedThisMonth = {};
  (contribRes.data || []).forEach((x) => { addedThisMonth[x.goal_id] = (addedThisMonth[x.goal_id] || 0) + Number(x.amount || 0); });
  const goals = (goalRes.data || []).map((g) => {
    // A goal kept in its own savings account has really moved the money, so
    // there is nothing left in the spending accounts to hold back.
    const moved = g.linked_account_id && byId[g.linked_account_id] && !balances.isSpending(byId[g.linked_account_id]);
    const added = Math.max(0, Number(g.current_amount || 0) - Number(g.initial_amount || 0));
    return {
      name: g.name,
      deadline: g.deadline,
      target_amount: rowCvt(g.target_amount, g.currency),
      current_amount: rowCvt(g.current_amount, g.currency),
      contributed_this_month: rowCvt(addedThisMonth[g.id], g.currency),
      reserved: moved ? 0 : rowCvt(added, g.currency),
    };
  });

  // Pay into, or payments out of, savings do not change what can be spent.
  const recurring = (recRes.data || [])
    .filter((r) => {
      if (isBillCopy(r)) return false; // the bill itself is counted
      const a = byId[r.account_id];
      if (!a) return true;
      const credit = String(a.type || '').toLowerCase() === 'credit';
      return balances.isSpending(a) || (credit && r.type === 'expense');
    })
    .map((r) => ({ ...r, amount: acctCvt(r.amount, r.account_id) }));

  const trail = trailRes.data || [];
  const available = computeAvailableToSpend({
    liquidBalance: balances.liquidAssets,
    bills: (billRes.data || []).map((b) => ({ ...b, amount: rowCvt(b.amount, b.currency) })),
    billStatuses: statusRes.data || [],
    goals,
    recurring,
    cards,
    avgDailySpend: everydayPace(trail, (e) => acctCvt(e.amount, e.account_id), now),
    hasAccounts: accounts.some((a) => a.is_active !== false),
    now,
  });
  return { available, balances, accounts, trail, acctCvt };
}
