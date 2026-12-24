import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll } from '../lib/query';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { payoff } from '../lib/payoff';
import { useGone, without } from '../lib/gone';

/**
 * Active debts. `current`, `min` and `starting` are in the display currency for
 * totals; the `native*` amounts and `currency` are what is stored.
 */
export function useDebts(method = 'avalanche') {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [all, setRows] = useKept(`${user?.id}:debts:${settings.currency}`);
  const gone = useGone();
  const rows = useMemo(() => without(all, gone), [all, gone]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const uid = user?.id;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const [res] = await queryAll([
        supabase.from('debts').select('*').eq('user_id', uid).eq('is_active', true).order('created_at', { ascending: true }),
      ]);
      setRows((res.data || []).map((d) => {
        const currency = d.currency || settings.currency;
        const apr = Number(d.interest_rate || 0);
        const nativeCurrent = Number(d.current_balance || 0);
        const nativeMin = Number(d.minimum_payment || 0);
        const nativeStarting = Math.max(Number(d.starting_balance || 0), nativeCurrent);
        const show = (n) => convert(n, currency, settings.currency);
        return {
          id: d.id, name: d.name, apr, currency, nativeCurrent, nativeMin, nativeStarting,
          dueDay: d.due_day || null, linkedCardId: d.linked_credit_account_id || null,
          current: show(nativeCurrent), min: show(nativeMin), starting: show(nativeStarting),
          payoff: payoff(nativeCurrent, apr, nativeMin),
        };
      }));
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, convert, settings.currency, setRows]);

  useEffect(() => { load(); }, [load, tick]);

  const list = rows || [];
  // Paid-off debts sink; the first one left is the one to put extra money into.
  const ordered = useMemo(
    () => [...(rows || [])].sort((a, b) => (a.current > 0 ? 0 : 1) - (b.current > 0 ? 0 : 1)
      || (method === 'avalanche' ? b.apr - a.apr : a.current - b.current)),
    [rows, method],
  );
  const total = list.reduce((s, d) => s + d.current, 0);
  const totalStart = list.reduce((s, d) => s + d.starting, 0);

  return { ordered, total, totalStart, paid: totalStart - total, loaded: !!rows, loading, error, reload: load, empty: !!rows && rows.length === 0 };
}
