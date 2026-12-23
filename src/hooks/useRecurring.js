import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll } from '../lib/query';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';

/** Repeating income and payments. Amounts are in their account's currency. */
export function useRecurring() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const [rows, setRows] = useKept(`${user?.id}:repeats:${settings.currency}`);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const uid = user?.id;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const [recRes, accRes] = await queryAll([
        supabase.from('recurring_transactions').select('*').eq('user_id', uid).order('next_due', { ascending: true }),
        supabase.from('accounts').select('id, name, currency').eq('user_id', uid),
      ]);
      const acct = {};
      (accRes.data || []).forEach((a) => { acct[a.id] = a; });
      setRows((recRes.data || []).map((r) => ({
        id: r.id, type: r.type, amount: Number(r.amount || 0),
        name: r.description || r.category || 'Repeating item',
        category: r.category || '', description: r.description || '',
        frequency: r.frequency || 'monthly', nextDue: r.next_due, isActive: r.is_active !== false,
        accountId: r.account_id, accountName: acct[r.account_id]?.name || null,
        currency: acct[r.account_id]?.currency || settings.currency,
      })));
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, settings.currency, setRows]);

  useEffect(() => { load(); }, [load, tick]);

  return { rows: rows || [], loaded: !!rows, loading, error, reload: load, empty: !!rows && rows.length === 0 };
}
