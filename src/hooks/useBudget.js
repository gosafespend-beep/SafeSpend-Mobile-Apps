import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, allRows, mustSucceed } from '../lib/query';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { usePeriod } from '../contexts/PeriodContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { categoryLook } from '../lib/categoryLook';
import { categoryNamer } from '../lib/txnRows';
import { monthsInRange } from '../lib/trends';
import { toLocalISODate } from '../lib/date';
import { computeRollover } from '../lib/budgetMath';

/**
 * Budget view for the chosen period. Limits are monthly, so a year or all time
 * is compared with the limit times the months covered (`months`); one month's
 * limit against a year of spending showed everyone as far over. With rollover
 * on, a single month's limit also carries what earlier months left or overspent.
 */
export function useBudget() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { start, end, mode } = usePeriod();
  const { settings } = useSettings();
  const { convert } = useFx();
  const rollover = !!settings.budgetRollover;
  const rolling = rollover && mode === 'month';
  const [data, setData] = useKept(`${user?.id}:budget:${mode}:${start}:${end}:${rollover}:${settings.currency}`);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError(null);
    try {
    // Rollover looks back over the trailing complete months the user was active
    // (bounded), accumulating each category's unused/overspent budget — a proper
    // envelope carry rather than a single-month snapshot.
    const startDate = new Date(start + 'T00:00:00');
    const ROLL_MONTHS = 6;
    const rollWindowStart = toLocalISODate(new Date(startDate.getFullYear(), startDate.getMonth() - ROLL_MONTHS, 1));

    const [catRes, budRes, expRes, incRes, prevExpRes, acctRes] = await queryAll([
      supabase.from('categories').select('id, name, icon, color').eq('user_id', user.id),
      supabase.from('budgets').select('category_id, monthly_limit, currency, created_at').eq('user_id', user.id),
      allRows(() => supabase.from('expenses').select('id, amount, category, account_id, date').eq('user_id', user.id).gte('date', start).lt('date', end)),
      allRows(() => supabase.from('incomes').select('id, amount, account_id, date').eq('user_id', user.id).gte('date', start).lt('date', end)),
      rolling ? allRows(() => supabase.from('expenses').select('id, amount, category, account_id, date').eq('user_id', user.id).gte('date', rollWindowStart).lt('date', start)) : Promise.resolve({ data: [] }),
      supabase.from('accounts').select('id, currency').eq('user_id', user.id),
    ]);

    const displayCur = settings.currency;
    const acctCur = {};
    (acctRes.data || []).forEach((a) => { acctCur[a.id] = a.currency; });
    const cvt = (amount, accId) => convert(Number(amount || 0), acctCur[accId] || displayCur, displayCur);

    const categories = catRes.data || [];
    const catById = {};
    categories.forEach((cat) => { catById[cat.id] = cat; });
    const catName = categoryNamer(categories);

    const spentByName = {};
    (expRes.data || []).forEach((e) => { const k = catName(e.category); spentByName[k] = (spentByName[k] || 0) + cvt(e.amount, e.account_id); });

    // Accumulate rollover only across trailing months that actually had activity,
    // so a brand-new user isn't credited months of "unused" budget they never had.
    const prevByMonthCat = {};
    const activeMonths = new Set();
    (prevExpRes.data || []).forEach((e) => {
      const ym = String(e.date).slice(0, 7);
      activeMonths.add(ym);
      const k = `${ym}|${catName(e.category)}`;
      prevByMonthCat[k] = (prevByMonthCat[k] || 0) + cvt(e.amount, e.account_id);
    });
    const rollMonths = Array.from(activeMonths);

    const dates = [...(expRes.data || []), ...(incRes.data || [])].map((r) => r.date).sort();
    const months = mode === 'month' ? 1 : monthsInRange(start, end, { firstActivity: dates[0] });

    const cats = (budRes.data || [])
      .map((b) => {
        const cat = catById[b.category_id];
        if (!cat) return null;
        const baseLimit = convert(Number(b.monthly_limit || 0), b.currency || displayCur, displayCur);
        // Rollover only from months the budget actually existed (created_at gate)
        // and clamped — a new budget must not bank credit for pre-budget months.
        const sinceYm = b.created_at ? String(b.created_at).slice(0, 7) : null;
        const spentByMonth = {};
        rollMonths.forEach((ym) => { spentByMonth[ym] = prevByMonthCat[`${ym}|${cat.name}`] || 0; });
        const roll = rolling ? computeRollover(rollMonths, baseLimit, spentByMonth, sinceYm) : 0;
        return {
          id: b.category_id,
          name: cat.name,
          ...categoryLook(cat.name, categories),
          currency: b.currency || displayCur,
          nativeLimit: Number(b.monthly_limit || 0),
          baseLimit,
          rollover: roll,
          limit: Math.max(0, baseLimit * months + roll),
          spent: spentByName[cat.name] || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.limit - a.limit);

    const income = (incRes.data || []).reduce((s, i) => s + cvt(i.amount, i.account_id), 0);
    const budgeted = cats.reduce((s, x) => s + x.baseLimit * months, 0);
    const spentInBudgets = cats.reduce((s, x) => s + x.spent, 0);
    const totalSpent = Object.values(spentByName).reduce((s, n) => s + n, 0);

    setData({
      income, budgeted, remaining: income - budgeted, cats, months, rolloverOn: rollover,
      spent: spentInBudgets, unbudgetedSpent: Math.max(0, totalSpent - spentInBudgets),
      hasCategories: categories.length > 0, hasSpending: totalSpent > 0,
    });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [user, start, end, mode, settings.currency, convert, rollover, rolling, setData]);

  useEffect(() => { load(); }, [load, tick]);

  return { data, loading, error, reload: load };
}

/**
 * Monthly limits from the last three full months: the average over the months
 * that have any spending, rounded up to a tidy number. Only reads; the screen
 * shows the list first and saves it with `applyAutoBudget`. Someone with one
 * month of history used to get a third of what they really spend.
 */
export async function suggestBudgets(userId, convert, displayCurrency = 'USD') {
  const now = new Date();
  const start = toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 3, 1));
  const end = toLocalISODate(new Date(now.getFullYear(), now.getMonth(), 1)); // exclude current partial month

  const [catRes, expRes, acctRes] = await queryAll([
    supabase.from('categories').select('id, name').eq('user_id', userId),
    allRows(() => supabase.from('expenses').select('id, amount, category, account_id, date').eq('user_id', userId).gte('date', start).lt('date', end)),
    supabase.from('accounts').select('id, currency').eq('user_id', userId),
  ]);
  const acctCur = {}; (acctRes.data || []).forEach((a) => { acctCur[a.id] = a.currency; });
  const cvt = (amt, accId) => convert(Number(amt || 0), acctCur[accId] || displayCurrency, displayCurrency);

  const idByName = {}; (catRes.data || []).forEach((c) => { idByName[c.name] = c.id; });
  const totalByName = {};
  const catName = categoryNamer(catRes.data || []);
  const active = new Set();
  (expRes.data || []).forEach((e) => { const k = catName(e.category); active.add(String(e.date).slice(0, 7)); totalByName[k] = (totalByName[k] || 0) + cvt(e.amount, e.account_id); });

  const niceRound = (n) => { if (n <= 0) return 0; const mag = Math.pow(10, Math.max(0, String(Math.round(n)).length - 2)); return Math.ceil(n / mag) * mag; };
  const rows = [];
  Object.entries(totalByName).forEach(([name, total]) => {
    const id = idByName[name];
    if (!id) return; // only categories that exist as records
    const monthly = niceRound(total / Math.max(1, active.size));
    // `monthly` was summed through cvt(), so it is already in displayCurrency.
    if (monthly > 0) rows.push({ name, user_id: userId, category_id: id, monthly_limit: monthly, currency: displayCurrency });
  });
  return rows.sort((a, b) => b.monthly_limit - a.monthly_limit);
}

/** Save suggested limits. Returns how many were set. */
export async function applyAutoBudget(rows) {
  if (!rows.length) return 0;
  await mustSucceed(supabase.from('budgets').upsert(rows.map(({ name, ...row }) => row), { onConflict: 'user_id,category_id' }));
  return rows.length;
}
