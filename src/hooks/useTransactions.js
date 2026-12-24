import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, allRows } from '../lib/query';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { usePeriod } from '../contexts/PeriodContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { cacheGet, cacheSet } from '../lib/cache';
import { dayLabel } from '../lib/date';
import { useGone, without } from '../lib/gone';
import { onRowEdited, withEdit } from '../lib/editedRows';
import { expenseRow, incomeRow, categoryNamer, newestFirst } from '../lib/txnRows';

/**
 * Transactions, newest first, grouped by day. `filter` is All | Income |
 * Expenses. Pass `{ allTime: true }` to ignore the chosen period (Search).
 * Each row keeps its account's currency in `amount`; `shown` is the same amount
 * in the display currency, which is what totals add up.
 */
export function useTransactions(filter = 'All', { allTime = false } = {}) {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const period = usePeriod();
  const start = allTime ? '1970-01-01' : period.start;
  const end = allTime ? '9999-12-31' : period.end;
  const uid = user?.id;
  const key = `txns:v2:${start}:${end}`;
  const [store, setStore] = useState({ key: null, rows: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const inRange = (q) => q.eq('user_id', uid).gte('date', start).lt('date', end);
      const [expRes, incRes, catRes, acctRes] = await queryAll([
        allRows(() => inRange(supabase.from('expenses').select('id, amount, category, note, date, created_at, account_id, is_recurring'))),
        allRows(() => inRange(supabase.from('incomes').select('id, amount, source, note, date, created_at, account_id, is_recurring'))),
        supabase.from('categories').select('id, name, icon, color').eq('user_id', uid),
        supabase.from('accounts').select('id, currency').eq('user_id', uid),
      ]);
      const currencyOf = {};
      (acctRes.data || []).forEach((a) => { currencyOf[a.id] = a.currency; });
      const categories = catRes.data || [];
      const opts = { categories, name: categoryNamer(categories), currencyOf };
      const rows = [
        ...(expRes.data || []).map((e) => expenseRow(e, opts)),
        ...(incRes.data || []).map((i) => incomeRow(i, opts)),
      ].sort(newestFirst);
      setStore({ key, rows });
      // The first page is enough to show something at once, or offline.
      if (!allTime) cacheSet(uid, key, rows.slice(0, 200));
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, start, end, allTime, key]);

  // Show the last good rows for this period while fresh ones load.
  useEffect(() => {
    if (!uid || allTime) return undefined;
    let active = true;
    cacheGet(uid, key).then((cached) => {
      if (active && cached) setStore((cur) => (cur.key === key ? cur : { key, rows: cached }));
    });
    return () => { active = false; };
  }, [uid, key, allTime]);

  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => onRowEdited((row) => setStore((cur) => (cur.key === key ? { key, rows: withEdit(cur.rows, row, start, end) } : cur))), [key, start, end]);

  // Never show one month's rows under another month's name.
  const gone = useGone();
  const rows = store.key === key ? without(store.rows, gone) : null;

  const days = useMemo(() => {
    const byDate = new Map();
    (rows || []).forEach((r) => {
      if (filter === 'Income' && r.type !== 'income') return;
      if (filter === 'Expenses' && r.type !== 'expense') return;
      if (!byDate.has(r.date)) byDate.set(r.date, []);
      byDate.get(r.date).push({ ...r, shown: convert(r.amount, r.currency || settings.currency, settings.currency) });
    });
    return [...byDate.entries()].map(([date, items]) => ({ date, label: dayLabel(date), items }));
  }, [rows, filter, convert, settings.currency]);

  return { days, loading, error, reload: load, loaded: !!rows, empty: !!rows && rows.length === 0 };
}
