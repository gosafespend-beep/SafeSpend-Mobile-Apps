import { setMonthStatus } from '../lib/mood';
import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { queryAll } from '../lib/query';
import { toLocalISODate } from '../lib/date';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { safeToSpendQueries, assembleSafeToSpend } from '../lib/safeToSpend';
import { categoryBaselines, sameSpanLastMonth } from '../lib/trends';
import { categoryLook } from '../lib/categoryLook';
import { expenseRow, incomeRow, categoryNamer, newestFirst } from '../lib/txnRows';
import { money } from '../lib/format';
import { cacheGet, cacheSet } from '../lib/cache';

/**
 * Everything on Home. Always the current month: Safe to Spend is about now, and
 * a period switch above it used to change every figure except that one.
 */
export function useDashboardData() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const uid = user?.id;
  const currency = settings.currency;
  const cacheKey = `home:v3:${toLocalISODate().slice(0, 7)}:${currency}`;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const now = new Date();
      const start = toLocalISODate(new Date(now.getFullYear(), now.getMonth(), 1));
      const end = toLocalISODate(new Date(now.getFullYear(), now.getMonth() + 1, 1));
      const recentFrom = toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      const core = safeToSpendQueries(uid, now);
      const results = await queryAll([
        ...core,
        supabase.from('incomes').select('id, amount, source, category, date, note, created_at, account_id').eq('user_id', uid).gte('date', recentFrom),
        supabase.from('categories').select('id, name, icon, color').eq('user_id', uid),
        supabase.from('budgets').select('monthly_limit, category_id, currency').eq('user_id', uid),
      ]);
      const [incomeRes, categoryRes, budgetRes] = results.slice(core.length);
      const { available, balances, accounts, trail, acctCvt } = assembleSafeToSpend(results, { convert, currency, now });

      const own = categoryRes.data || [];
      const nameById = {};
      own.forEach((k) => { nameById[k.id] = k.name; });
      const catName = categoryNamer(own);
      const acctCur = {};
      accounts.forEach((a) => { acctCur[a.id] = a.currency; });

      const inMonth = (r) => r.date >= start && r.date < end;
      const spending = trail.map((e) => ({ ...e, category: catName(e.category), amount: acctCvt(e.amount, e.account_id) }));
      const spentNow = spending.filter(inMonth);
      const earnedNow = (incomeRes.data || []).filter(inMonth);
      const totalExpenses = spentNow.reduce((s, e) => s + e.amount, 0);
      const totalIncome = earnedNow.reduce((s, i) => s + acctCvt(i.amount, i.account_id), 0);

      const budgetByName = {};
      (budgetRes.data || []).forEach((b) => {
        const n = nameById[b.category_id];
        if (n) budgetByName[n] = convert(Number(b.monthly_limit || 0), b.currency || currency, currency);
      });
      const byCat = {};
      spentNow.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
      const categories = [...new Set([...Object.keys(byCat), ...Object.keys(budgetByName)])]
        .map((name) => ({ id: name, name, total: byCat[name] || 0, budget: budgetByName[name] || 0, ...categoryLook(name, own) }))
        .sort((a, b) => b.total - a.total);
      const budgeted = categories.filter((k) => k.budget > 0);

      const opts = { categories: own, name: catName, currencyOf: acctCur };
      const txns = [
        ...trail.map((e) => expenseRow(e, opts)),
        ...(incomeRes.data || []).map((i) => incomeRow(i, opts)),
      ].sort(newestFirst).slice(0, 6);

      const payload = {
        balance: balances.netWorth,
        accountCount: accounts.filter((a) => a.is_active !== false).length,
        totalIncome, totalExpenses, net: totalIncome - totalExpenses,
        categories,
        totalBudget: budgeted.reduce((s, k) => s + k.budget, 0),
        budgetSpent: budgeted.reduce((s, k) => s + k.total, 0),
        txns,
        everLogged: (results[1].data || []).length + (results[2].data || []).length > 0,
        available,
        prevMonthExpenses: sameSpanLastMonth(spending, now),
        categoryBaselines: categoryBaselines(spending, { now }),
        multiCurrency: balances.multiCurrency,
        has: {
          bill: (results[4].data || []).some((b) => b.is_active !== false),
          goal: (results[6].data || []).length > 0,
          pay: (results[8].data || []).some((r) => r.type === 'income' && r.is_active !== false),
          debt: (results[9].data || []).length > 0,
        },
        asOf: now.getTime(),
      };
      setMonthStatus(available.status);
      setData(payload);
      cacheSet(uid, cacheKey, payload);

      // Feed the Android home-screen widget: a stable key the native
      // AppWidgetProvider reads straight out of AsyncStorage's database. The
      // amount is formatted here so the widget needs no currency logic, and the
      // hide-balances setting masks it. The widget knows safe|caution|danger.
      const masked = settings.hideBalances;
      const fresh = available.status === 'new';
      AsyncStorage.setItem('widget:safeToSpend', JSON.stringify({
        formatted: masked ? '••••' : money(available.availableToSpend, { currency }),
        status: fresh ? 'safe' : available.status,
        message: masked ? 'Balances hidden' : fresh ? 'Open SafeSpend to finish setting up' : available.statusMessage,
        updatedAt: now.toISOString(),
      })).catch(() => {});
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, currency, convert, settings.hideBalances, cacheKey]);

  // Show the last good numbers at once (cold start, offline) while fresh ones load.
  useEffect(() => {
    if (!uid) return undefined;
    let active = true;
    cacheGet(uid, cacheKey).then((cached) => { if (active && cached) setData((cur) => cur || cached); });
    return () => { active = false; };
  }, [uid, cacheKey]);

  useEffect(() => { load(); }, [load, tick]);

  return { data, loading, error, reload: load };
}
