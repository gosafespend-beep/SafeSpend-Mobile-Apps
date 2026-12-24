import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, allRows } from '../lib/query';
import { toLocalISODate, daysUntil } from '../lib/date';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { occurrencesLeftThisMonth } from '../lib/available';
import { isBillCopy } from '../lib/recurring';
import { findSubscriptions } from '../lib/subscriptions';
import { expenseRow, incomeRow } from '../lib/txnRows';
import { useBills } from './useBills';
import { useRecurring } from './useRecurring';

/**
 * Everything that repeats, for one month: bills the person pays themselves,
 * payments and pay that are recorded for them, and spending that looks like a
 * subscription but is not tracked yet.
 *
 * items: { key, kind: 'bill' | 'rule' | 'recorded', name, amount, nativeAmount,
 *          currency, income, date, state: 'paid'|'overdue'|'due'|'recorded', source }
 */
export function useUpcoming(year, month) {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const uid = user?.id;
  const billState = useBills(year, month);
  const ruleState = useRecurring();
  const [extra, setExtra] = useKept(`${user?.id}:upcoming:${year}-${month}`);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const key = `${year}-${month}`;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const now = new Date();
      const start = toLocalISODate(new Date(year, month, 1));
      const end = toLocalISODate(new Date(year, month + 1, 1));
      const since = toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 6, now.getDate()));
      const recorded = (table, cols) => supabase.from(table).select(cols).eq('user_id', uid).eq('is_recurring', true).gte('date', start).lt('date', end);
      const [exp, inc, trail, cats, accts] = await queryAll([
        recorded('expenses', 'id, amount, category, note, date, created_at, account_id, is_recurring'),
        recorded('incomes', 'id, amount, source, note, date, created_at, account_id, is_recurring'),
        allRows(() => supabase.from('expenses').select('id, amount, category, note, date, account_id, is_recurring').eq('user_id', uid).gte('date', since)),
        supabase.from('categories').select('id, name, icon, color').eq('user_id', uid),
        supabase.from('accounts').select('id, currency').eq('user_id', uid),
      ]);
      const currencyOf = {};
      (accts.data || []).forEach((a) => { currencyOf[a.id] = a.currency; });
      const opts = { categories: cats.data || [], currencyOf };
      setExtra({
        key,
        recorded: [...(exp.data || []).map((e) => expenseRow(e, opts)), ...(inc.data || []).map((i) => incomeRow(i, opts))],
        trail: (trail.data || []).map((e) => expenseRow(e, opts)),
      });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, year, month, key, setExtra]);

  useEffect(() => { load(); }, [load, tick]);

  const bills = billState.data && billState.data.year === year && billState.data.month === month ? billState.data : null;
  const ready = !!bills && ruleState.loaded && extra?.key === key;
  // The bill is already in the list, so a repeating copy of it is not another payment.
  const rows = useMemo(() => ruleState.rows.filter((r) => !isBillCopy(r)), [ruleState.rows]);

  const data = useMemo(() => {
    if (!ready) return null;
    const now = new Date();
    const show = (n, cur) => convert(n, cur || settings.currency, settings.currency);
    const start = toLocalISODate(new Date(year, month, 1));
    const end = toLocalISODate(new Date(year, month + 1, 0));
    const items = [
      ...bills.bills.map((b) => ({
        key: `bill-${b.id}`, kind: 'bill', name: b.name, amount: b.amount, nativeAmount: b.nativeAmount, currency: b.currency,
        income: false, date: b.date, state: b.paid ? 'paid' : b.overdue ? 'overdue' : 'due', source: b,
      })),
      ...rows.filter((r) => r.isActive && r.nextDue).flatMap((r) => (
        occurrencesLeftThisMonth({ next_due: r.nextDue, frequency: r.frequency }, now, end).filter((d) => d >= start).map((date) => ({
          key: `rule-${r.id}-${date}`, kind: 'rule', name: r.name, amount: show(r.amount, r.currency), nativeAmount: r.amount, currency: r.currency,
          income: r.type === 'income', date, state: 'due', source: r,
        })))),
      ...extra.recorded.map((t) => ({
        key: t.id, kind: 'recorded', name: t.label, amount: show(t.amount, t.currency), nativeAmount: t.amount, currency: t.currency,
        income: t.type === 'income', date: t.date, state: 'recorded', source: t,
      })),
    ].sort((a, b) => (a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1))
      .map((i) => ({ ...i, daysLeft: daysUntil(i.date, now) }));
    const total = (list) => list.reduce((s, i) => s + i.amount, 0);
    const waiting = items.filter((i) => i.state === 'due' || i.state === 'overdue');
    return {
      items,
      toPay: total(waiting.filter((i) => !i.income)),
      toArrive: total(waiting.filter((i) => i.income)),
      paused: rows.filter((r) => !r.isActive),
      anything: bills.activeCount > 0 || rows.length > 0,
      possible: findSubscriptions(
        extra.trail.map((t) => ({ ...t, native: t.amount, category: t.cat, amount: show(t.amount, t.currency) })),
        [...rows.flatMap((r) => [r.name, r.description]), ...bills.bills.map((b) => b.name)],
        now,
      ),
    };
  }, [ready, bills, rows, extra, convert, settings.currency, year, month]);

  const reload = useCallback(() => { billState.reload(); ruleState.reload(); load(); }, [billState.reload, ruleState.reload, load]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    data, error: error || billState.error || ruleState.error, loading: loading || billState.loading || ruleState.loading,
    reload, markPaid: billState.markPaid, undoPaid: billState.undoPaid,
  };
}
