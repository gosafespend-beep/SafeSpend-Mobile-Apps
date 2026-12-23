import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, allRows } from '../lib/query';
import { toLocalISODate, parseLocalDate, monthName, weekStartsOn } from '../lib/date';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { hsl, c } from '../theme/tokens';
import { usePeriod } from '../contexts/PeriodContext';
import { computeBalances } from '../lib/balances';
import { countableDebts, netWorthHistory } from '../lib/netWorth';
import { billAppliesTo, dueDayIn } from '../lib/billSchedule';
import { isBillCopy } from '../lib/recurring';
import { monthsInRange } from '../lib/trends';
import { categoryNamer } from '../lib/txnRows';
import { categoryLook } from '../lib/categoryLook';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const iso = toLocalISODate;
const monthKey = (d) => iso(d).slice(0, 7);
/** How often a frequency comes round in an average month. */
const PER_MONTH = { daily: 365 / 12, weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, yearly: 1 / 12 };
const FORECAST_MONTHS = 6;

/**
 * Which months the trend charts draw. One month is shown with the five before
 * it; a year from January to its end (or to now); all time as the last twelve.
 */
export function trendMonths({ mode, year, month }, now = new Date()) {
  const out = [];
  if (mode === 'year') {
    const thisYear = year === now.getFullYear();
    // A year with one or two months behind it is not a trend yet.
    const last = thisYear ? Math.max(now.getMonth(), 0) : 11;
    const first = Math.min(0, last - (FORECAST_MONTHS - 1));
    for (let m = first; m <= last; m++) out.push(new Date(year, m, 1));
    return out;
  }
  const end = mode === 'all' ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(year, month, 1);
  for (let i = (mode === 'all' ? 12 : FORECAST_MONTHS) - 1; i >= 0; i--) out.push(new Date(end.getFullYear(), end.getMonth() - i, 1));
  return out;
}

/**
 * Everything Reports shows, for the period chosen at the top (the same one as
 * Activity and Budget). The health score and forecast always describe now, from
 * the last six months, whatever period is on screen.
 */
export function useAnalytics() {
  const { mode, year, month, start: periodStart, end: periodEnd } = usePeriod();
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [data, setData] = useKept(`${user?.id}:reports:${mode}:${periodStart}:${periodEnd}:${settings.currency}`);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError(null);
    try {
      const now = new Date();
      const trend = trendMonths({ mode, year, month }, now);
      const recentStart = iso(new Date(now.getFullYear(), now.getMonth() - FORECAST_MONTHS, 1));
      const fetchStart = [periodStart, iso(trend[0]), recentStart].sort()[0];
      const uid = user.id;
      const [
        exRes, inRes, allExpRes, allIncRes, allXferRes, acctRes, budRes, catRes,
        debtRes, goalRes, contribRes, billRes, statusRes, recurRes, assetRes, liabRes,
      ] = await queryAll([
        allRows(() => supabase.from('expenses').select('id, amount, date, category, note, account_id').eq('user_id', uid).gte('date', fetchStart)),
        allRows(() => supabase.from('incomes').select('id, amount, date, source, account_id').eq('user_id', uid).gte('date', fetchStart)),
        allRows(() => supabase.from('expenses').select('account_id, amount').eq('user_id', uid)),
        allRows(() => supabase.from('incomes').select('account_id, amount').eq('user_id', uid)),
        allRows(() => supabase.from('transfers').select('from_account_id, to_account_id, amount, to_amount').eq('user_id', uid)),
        supabase.from('accounts').select('id, initial_balance, type, is_active, name, color, currency').eq('user_id', uid),
        supabase.from('budgets').select('category_id, monthly_limit, currency').eq('user_id', uid),
        supabase.from('categories').select('id, name, icon, color, is_need').eq('user_id', uid),
        supabase.from('debts').select('name, interest_rate, minimum_payment, current_balance, starting_balance, currency, is_active, linked_credit_account_id').eq('user_id', uid).eq('is_active', true),
        supabase.from('savings_goals').select('id, name, target_amount, current_amount, currency').eq('user_id', uid),
        supabase.from('goal_contributions').select('amount, date, goal_id').eq('user_id', uid).gte('date', iso(trend[0])),
        supabase.from('bills').select('id, name, amount, currency, due_day, created_at').eq('user_id', uid).eq('is_active', true),
        supabase.from('bill_statuses').select('bill_id, is_paid').eq('user_id', uid).eq('month', now.getMonth()).eq('year', now.getFullYear()),
        supabase.from('recurring_transactions').select('type, amount, description, next_due, frequency, is_active, account_id').eq('user_id', uid),
        supabase.from('assets').select('value, currency').eq('user_id', uid),
        supabase.from('liabilities').select('value, currency').eq('user_id', uid),
      ]);

      const cats = catRes.data || [];
      const byId = {}; const needByName = {};
      cats.forEach((cat) => { byId[cat.id] = cat; needByName[cat.name] = !!cat.is_need; });
      const resolveName = categoryNamer(cats);
      const colorFor = (name) => hsl(categoryLook(name, cats).color);

      // Pre-convert each transaction into the display currency (its account's
      // currency → display) so every flow aggregate below is currency-correct.
      // `_amt` is a no-op for single-currency users.
      const displayCur = settings.currency;
      const acctCur = {};
      (acctRes.data || []).forEach((a) => { acctCur[a.id] = a.currency; });
      const cvt = (amount, accId) => convert(Number(amount || 0), acctCur[accId] || displayCur, displayCur);
      // Bills, goals, debts, budgets, assets and liabilities each carry their own
      // `currency` column (NOT NULL DEFAULT 'USD') rather than inheriting an
      // account's, so they convert by row rather than by account. Declared here
      // beside `cvt` because the first use is the budget limits far above.
      const rowCvt = (v, cur) => convert(Number(v || 0), cur || displayCur, displayCur);
      const allExp = (exRes.data || []).map((e) => ({ ...e, _amt: cvt(e.amount, e.account_id) }));
      const allInc = (inRes.data || []).map((i) => ({ ...i, _amt: cvt(i.amount, i.account_id) }));
      const inPeriod = (dstr) => { const d = dstr; return d >= periodStart && d < periodEnd; };

      // ── Monthly buckets (trend) ───────────────────────────────
      const months = trend.map((d) => ({ key: monthKey(d), label: monthName(d.getMonth(), { short: true }), income: 0, expense: 0, needs: 0, wants: 0 }));
      const midx = {}; months.forEach((m, i) => { midx[m.key] = i; });
      allExp.forEach((e) => {
        const k = String(e.date).slice(0, 7);
        if (midx[k] != null) {
          const amt = e._amt;
          months[midx[k]].expense += amt;
          if (needByName[resolveName(e.category)]) months[midx[k]].needs += amt; else months[midx[k]].wants += amt;
        }
      });
      allInc.forEach((i2) => { const k = String(i2.date).slice(0, 7); if (midx[k] != null) months[midx[k]].income += i2._amt; });
      const monthly = months.map((m) => ({ label: m.label, income: m.income, expense: m.expense, net: m.income - m.expense, savingsRate: m.income > 0 ? Math.round(((m.income - m.expense) / m.income) * 100) : 0 }));
      let run = 0;
      const cumulative = months.map((m) => { run += m.income - m.expense; return { label: m.label, value: run }; });
      const needsWantsMonthly = months.map((m) => ({ label: m.label, needs: m.needs, wants: m.wants }));

      // ── Period aggregates ─────────────────────────────────────
      const byCat = {}; const byMerchant = {}; const byWeekday = WEEKDAYS.map((w) => ({ label: w, value: 0 }));
      let needs = 0; let wants = 0; let totalExpense = 0;
      allExp.filter((e) => inPeriod(String(e.date))).forEach((e) => {
        const name = resolveName(e.category);
        const amt = e._amt;
        byCat[name] = (byCat[name] || 0) + amt;
        const merch = (e.note || name).trim();
        byMerchant[merch] = (byMerchant[merch] || 0) + amt;
        byWeekday[parseLocalDate(e.date).getDay()].value += amt;
        totalExpense += amt;
        if (needByName[name]) needs += amt; else wants += amt;
      });
      const categories = Object.entries(byCat).map(([name, value]) => ({ name, value, color: colorFor(name), isNeed: !!needByName[name] })).sort((a, b) => b.value - a.value);
      const donut = totalExpense > 0 ? categories.map((x) => ({ color: x.color, share: x.value / totalExpense })) : [];
      const merchants = Object.entries(byMerchant).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);

      const weekday = byWeekday.map((_, i) => byWeekday[(i + weekStartsOn()) % 7]);

      const bySource = {}; let totalIncome = 0;
      allInc.filter((i2) => inPeriod(String(i2.date))).forEach((i2) => {
        const s = (i2.source || 'Income').trim();
        const amt = i2._amt;
        bySource[s] = (bySource[s] || 0) + amt; totalIncome += amt;
      });
      const incomeBySource = Object.entries(bySource).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

      // Budget vs actual. Limits are monthly, so a longer period is compared with
      // the limit times its months, never a year of spending with one month.
      const firstDate = [...allExp, ...allInc].filter((r) => inPeriod(String(r.date))).map((r) => r.date).sort()[0];
      const periodMonths = mode === 'month' ? 1 : monthsInRange(periodStart, periodEnd, { firstActivity: firstDate, now });
      const limitByName = {};
      (budRes.data || []).forEach((b) => { const n = byId[b.category_id]?.name; if (n) limitByName[n] = rowCvt(b.monthly_limit, b.currency); });
      const budgetVsActual = Object.entries(limitByName).filter(([, lim]) => lim > 0).map(([name, perMonthLimit]) => {
        const limit = perMonthLimit * periodMonths;
        const actual = byCat[name] || 0;
        return { label: name, actual, limit, pct: Math.min(100, (actual / limit) * 100), color: actual > limit ? c('expense') : colorFor(name) };
      }).sort((a, b) => b.actual - a.actual);

      // ── Balances / net worth ──────────────────────────────────
      const bal = computeBalances(acctRes.data || [], allExpRes.data || [], allIncRes.data || [], allXferRes.data || [], { convert, displayCurrency: displayCur });
      const manualAssets = (assetRes.data || []).reduce((s2, a) => s2 + rowCvt(a.value, a.currency), 0);
      const manualLiabs = (liabRes.data || []).reduce((s2, a) => s2 + rowCvt(a.value, a.currency), 0);
      const totalAssets = bal.assets + manualAssets;
      const trackedDebt = countableDebts(debtRes.data || [], acctRes.data || []).reduce((s2, d) => s2 + rowCvt(d.current_balance, d.currency), 0);
      const totalLiabilities = bal.liabilities + manualLiabs + trackedDebt;
      const netWorth = totalAssets - totalLiabilities;
      const accountsList = bal.list.filter((a) => a.isActive).map((a) => ({ label: a.name, value: rowCvt(a.balance, a.currency), color: a.credit ? c('expense') : c('primary') })).sort((a, b) => b.value - a.value);
      const flows = [...allInc.map((r) => ({ date: r.date, net: r._amt })), ...allExp.map((r) => ({ date: r.date, net: -r._amt }))];
      const past = netWorthHistory(netWorth, flows, months.map((m) => m.key));
      const nwTrend = months.map((m, i) => ({ label: m.label, value: Math.round(past[i]) }));

      // ── The last six whole months, for the forecast and health score ──
      const recentKeys = [];
      for (let i = FORECAST_MONTHS; i >= 0; i--) recentKeys.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
      const recentBy = {};
      recentKeys.forEach((k) => { recentBy[k] = { income: 0, expense: 0 }; });
      allExp.forEach((r) => { const m = recentBy[String(r.date).slice(0, 7)]; if (m) m.expense += r._amt; });
      allInc.forEach((r) => { const m = recentBy[String(r.date).slice(0, 7)]; if (m) m.income += r._amt; });
      const thisMonth = recentBy[recentKeys[recentKeys.length - 1]];
      // Months before the first entry are not months of spending nothing.
      const whole = recentKeys.slice(0, -1).map((k) => recentBy[k]);
      const firstActive = whole.findIndex((m) => m.income || m.expense);
      const completeMonths = firstActive < 0 ? [] : whole.slice(firstActive).map((m) => ({ ...m, net: m.income - m.expense }));

      const spentThisMonth = {};
      allExp.filter((e) => String(e.date).slice(0, 7) === monthKey(now)).forEach((e) => { const n = resolveName(e.category); spentThisMonth[n] = (spentThisMonth[n] || 0) + e._amt; });
      const limits = Object.entries(limitByName).filter(([, lim]) => lim > 0);
      const budgetAdherence = limits.length ? limits.filter(([n, lim]) => (spentThisMonth[n] || 0) <= lim).length / limits.length : null;

      // ── Debt ──────────────────────────────────────────────────
      const debts = (debtRes.data || []).map((d) => ({
        name: d.name, current: rowCvt(d.current_balance, d.currency),
        starting: rowCvt(Math.max(Number(d.starting_balance || 0), Number(d.current_balance || 0)), d.currency),
        apr: Number(d.interest_rate || 0), min: rowCvt(d.minimum_payment, d.currency),
      }));
      const debtTotal = debts.reduce((s, d) => s + d.current, 0);
      const debtStart = debts.reduce((s, d) => s + d.starting, 0);
      // Payoff projection: each month accrue interest, pay the total minimums,
      // then roll any freed-up payment into the highest-APR remaining debt (the
      // avalanche effect). Far more honest than a flat, interest-free line.
      const payoff = debts.filter((d) => d.current > 0)
        .map((d) => ({ bal: d.current, apr: Math.max(0, d.apr), min: Math.max(0, d.min) }))
        .sort((a, b) => b.apr - a.apr);
      const monthlyPool = payoff.reduce((s, d) => s + d.min, 0);
      const monthAhead = (n) => monthName(now.getMonth() + n, { short: true });
      const debtPayoff = [{ label: 'Now', value: Math.round(debtTotal) }];
      let mo = 0;
      while (payoff.some((d) => d.bal > 0.5) && mo < 12) {
        mo += 1;
        payoff.forEach((d) => { if (d.bal > 0) d.bal += d.bal * (d.apr / 100 / 12); }); // interest
        let pay = monthlyPool;
        payoff.forEach((d) => { if (d.bal > 0 && pay > 0) { const p = Math.min(d.min, d.bal, pay); d.bal -= p; pay -= p; } }); // minimums
        for (const d of payoff) { if (pay <= 0.005) break; if (d.bal > 0) { const p = Math.min(pay, d.bal); d.bal -= p; pay -= p; } } // extra → highest APR
        debtPayoff.push({ label: monthAhead(mo), value: Math.round(payoff.reduce((s, d) => s + Math.max(0, d.bal), 0)) });
      }

      // ── Goals ─────────────────────────────────────────────────
      const goals = (goalRes.data || []).map((g) => {
        const target = rowCvt(g.target_amount, g.currency); const current = rowCvt(g.current_amount, g.currency);
        return { name: g.name, current, target, pct: target > 0 ? Math.min(100, (current / target) * 100) : 0 };
      }).sort((a, b) => b.pct - a.pct);
      const goalSaved = goals.reduce((s, g) => s + g.current, 0);
      const goalTarget = goals.reduce((s, g) => s + g.target, 0);
      const contribMonths = {};
      months.forEach((m) => { contribMonths[m.key] = 0; });
      // A contribution has no currency of its own — it is denominated in the goal
      // it was paid into, and this chart sums across ALL goals in display currency.
      const goalCur = {};
      (goalRes.data || []).forEach((g) => { goalCur[g.id] = g.currency; });
      (contribRes.data || []).forEach((cn) => { const k = String(cn.date).slice(0, 7); if (contribMonths[k] != null) contribMonths[k] += rowCvt(cn.amount, goalCur[cn.goal_id]); });
      const goalContribMonthly = months.map((m) => ({ label: m.label, value: contribMonths[m.key] || 0 }));

      // ── Forecast (history-based cash-flow) ────────────────────
      // Known recurring commitments (shown in the run-rate card).
      // Recurring rows are denominated in their account, bills in their own
      // `currency` column; both land in the same recurringNet as each other.
      const perMonth = (r) => cvt(r.amount, r.account_id) * (PER_MONTH[r.frequency] || 1);
      const activeRec = (recurRes.data || []).filter((r) => r.is_active !== false && !isBillCopy(r));
      const monthlyIncome = activeRec.filter((r) => r.type === 'income').reduce((s, r) => s + perMonth(r), 0);
      const monthlyRecExpense = activeRec.filter((r) => r.type === 'expense').reduce((s, r) => s + perMonth(r), 0);
      const monthlyBills = (billRes.data || []).reduce((s2, b) => s2 + rowCvt(b.amount, b.currency), 0);
      const recurringNet = monthlyIncome - monthlyRecExpense - monthlyBills;
      // Real behaviour: average net over the COMPLETE prior months (exclude the
      // current partial month). This works even when the user set up no recurring
      // items, and reflects what actually happens — not a straight line of nothing.
      const histAvgNet = completeMonths.length ? completeMonths.reduce((s, m) => s + m.net, 0) / completeMonths.length : 0;
      const useHistory = completeMonths.length >= 2;
      const projMonthlyNet = useHistory ? histAvgNet : recurringNet;
      // Project SPENDABLE (liquid) balance forward and flag the first month it dips
      // below zero — the "you'll run low around …" cash-flow warning.
      const fcSeries = []; let fcBal = bal.liquidAssets; let lowBalanceMonth = null;
      for (let i = 0; i <= 6; i++) {
        fcSeries.push({ label: i === 0 ? 'Now' : monthAhead(i), value: Math.round(fcBal) });
        if (i > 0 && fcBal < 0 && lowBalanceMonth == null) lowBalanceMonth = i;
        fcBal += projMonthlyNet;
      }
      const paidByBill = {}; (statusRes.data || []).forEach((s) => { if (s.is_paid) paidByBill[s.bill_id] = true; });
      const [y, mo0] = [now.getFullYear(), now.getMonth()];
      const upcomingBills = (billRes.data || []).filter((b) => !paidByBill[b.id] && billAppliesTo(b, y, mo0))
        .map((b) => ({ name: b.name, amount: rowCvt(b.amount, b.currency), date: iso(new Date(y, mo0, dueDayIn(b, y, mo0))) }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));

      setData({
        periodMonths, monthly, cumulative, needsWantsMonthly,
        categories, donut, merchants, budgetVsActual, weekday, totalExpense,
        incomeBySource, incomeStreams: incomeBySource.length, totalIncome, net: totalIncome - totalExpense,
        netWorth, totalAssets, totalLiabilities, accountsList, nwTrend,
        debts, debtTotal, debtStart, debtPaid: debtStart - debtTotal, debtPayoff,
        goals, goalSaved, goalTarget, goalContribMonthly,
        needs, wants,
        forecast: { series: fcSeries, monthlyIncome, monthlyExpense: monthlyRecExpense, monthlyBills, recurringNet, monthlyNet: projMonthlyNet, basis: useHistory ? 'history' : 'recurring', lowBalanceMonth, hasRecurring: activeRec.length > 0 },
        upcomingBills,
        health: {
          completeMonths, thisMonth, budgetAdherence, liquidAssets: bal.liquidAssets, totalDebt: totalLiabilities,
        },
        multiCurrency: bal.multiCurrency,
        displayCurrency: displayCur,
      });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [user, mode, year, month, periodStart, periodEnd, convert, settings.currency, setData]);

  useEffect(() => { load(); }, [load, tick]);

  return { data, loading, error, reload: load };
}
