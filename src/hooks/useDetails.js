import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, queryOne } from '../lib/query';
import { toLocalISODate } from '../lib/date';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { expenseRow, incomeRow, newestFirst } from '../lib/txnRows';

/** Load one thing, again after any change, keeping "failed" apart from "empty". */
function useLoad(read, deps, empty) {
  const { tick } = useRefresh();
  const [state, setState] = useState({ data: empty, loading: true, error: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await read();
      setState({ data, loading: false, error: null });
    } catch (error) { setState((s) => ({ ...s, loading: false, error })); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, tick]);
  return { ...state, reload: load };
}

/** This month in and out for an account, and what happened on it lately. */
export function useAccountActivity(accountId) {
  const { user } = useAuth();
  const uid = user?.id;
  const { data, ...rest } = useLoad(async () => {
    if (!uid || !accountId) return null;
    const now = new Date();
    const start = toLocalISODate(new Date(now.getFullYear(), now.getMonth(), 1));
    const end = toLocalISODate(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    const recent = (q) => q.eq('user_id', uid).eq('account_id', accountId).order('date', { ascending: false }).limit(30);
    const month = (table) => supabase.from(table).select('amount, account_id').eq('user_id', uid).eq('account_id', accountId).gte('date', start).lt('date', end);
    const [exp, inc, monthExp, monthInc, catRes, accRes, xferRes] = await queryAll([
      recent(supabase.from('expenses').select('id, amount, category, note, date, created_at, account_id, is_recurring')),
      recent(supabase.from('incomes').select('id, amount, source, note, date, created_at, account_id, is_recurring')),
      month('expenses'),
      month('incomes'),
      supabase.from('categories').select('id, name, icon, color').eq('user_id', uid),
      supabase.from('accounts').select('id, name, currency').eq('user_id', uid),
      supabase.from('transfers').select('id, from_account_id, to_account_id, amount, to_amount, date, note, created_at').eq('user_id', uid).or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`).order('date', { ascending: false }).limit(30),
    ]);
    const currencyOf = {}; const nameOf = {};
    (accRes.data || []).forEach((a) => { currencyOf[a.id] = a.currency; nameOf[a.id] = a.name; });
    const opts = { categories: catRes.data || [], currencyOf };
    const sum = (res) => (res.data || []).reduce((s, x) => s + Number(x.amount || 0), 0);
    // A transfer changes the balance, so it belongs in the account's history.
    const transfers = (xferRes.data || []).map((t) => {
      const out = t.from_account_id === accountId;
      return {
        id: `t-${t.id}`, type: 'transfer', out, date: t.date, createdAt: t.created_at || '',
        label: out ? `To ${nameOf[t.to_account_id] || 'another account'}` : `From ${nameOf[t.from_account_id] || 'another account'}`,
        cat: 'Transfer', amount: Number((out ? t.amount : t.to_amount ?? t.amount) || 0), currency: currencyOf[accountId], icon: 'arrowUpDown', color: null,
      };
    });
    return {
      monthOut: sum(monthExp), monthIn: sum(monthInc),
      txns: [
        ...(exp.data || []).map((e) => expenseRow(e, opts)),
        ...(inc.data || []).map((i) => incomeRow(i, opts)),
        ...transfers,
      ].sort(newestFirst).slice(0, 30),
    };
  }, [uid, accountId], null);
  return { monthIn: 0, monthOut: 0, txns: [], ...(data || {}), loaded: !!data, ...rest };
}

/** Money put toward a goal. Amounts are in the goal's currency. */
export function useGoalContributions(goalId) {
  const { user } = useAuth();
  const uid = user?.id;
  const { data, ...rest } = useLoad(async () => {
    if (!uid || !goalId) return [];
    const rows = await queryOne(supabase.from('goal_contributions').select('id, amount, date, note') /* currency-safe: in the goal's currency */
      .eq('user_id', uid).eq('goal_id', goalId).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(200));
    return (rows || []).map((x) => ({ id: x.id, amount: Number(x.amount || 0), date: x.date, note: x.note || '' }));
  }, [uid, goalId], null);
  return { items: data || [], loaded: !!data, ...rest };
}

/** Payments made on a debt. Amounts are in the debt's currency. */
export function useDebtPayments(debtId) {
  const { user } = useAuth();
  const uid = user?.id;
  const { data, ...rest } = useLoad(async () => {
    if (!uid || !debtId) return [];
    const rows = await queryOne(supabase.from('debt_payments').select('id, amount, date, note') /* currency-safe: in the debt's currency */
      .eq('user_id', uid).eq('debt_id', debtId).order('date', { ascending: false }).limit(200));
    return (rows || []).map((x) => ({ id: x.id, amount: Number(x.amount || 0), date: x.date, note: x.note || '' }));
  }, [uid, debtId], null);
  return { items: data || [], loaded: !!data, ...rest };
}

/** The account a transaction belongs to, which list rows only know by id. */
export function useTransactionDetail(txn) {
  const { user } = useAuth();
  const uid = user?.id;
  const { data, ...rest } = useLoad(async () => {
    const [prefix, rawId] = String(txn?.id || '').split(/-(.+)/);
    const table = prefix === 'e' ? 'expenses' : prefix === 'i' ? 'incomes' : null;
    if (!uid || !table || !rawId) return null;
    const row = await queryOne(supabase.from(table).select('note, account_id, is_recurring').eq('id', rawId).maybeSingle());
    if (!row) return { gone: true };
    const account = row.account_id
      ? await queryOne(supabase.from('accounts').select('name, currency').eq('id', row.account_id).maybeSingle())
      : null;
    return { note: row.note, account: account?.name || null, accountId: row.account_id, isRecurring: !!row.is_recurring };
  }, [uid, txn?.id], null);
  return { note: null, account: null, ...(data || {}), loaded: !!data, ...rest };
}
