import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll } from '../lib/query';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { useGone, without } from '../lib/gone';
import { normalizeIcon } from '../lib/icons';
import { formatDate, parseLocalDate, daysUntil } from '../lib/date';

/** Months left to save in, counting this one until the deadline's month. */
export function monthsLeft(deadline, now = new Date()) {
  const d = parseLocalDate(deadline);
  if (!d || daysUntil(deadline, now) < 0) return null;
  return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth()));
}

/**
 * Savings goals. `current` and `target` are in the display currency so they can
 * be totalled; `nativeCurrent`, `nativeTarget` and `currency` are what the goal
 * is stored in, and what an edit form must show.
 */
export function useGoals() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [all, setData] = useKept(`${user?.id}:goals:${settings.currency}`);
  const gone = useGone();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const uid = user?.id;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const [goalRes, accRes] = await queryAll([
        supabase.from('savings_goals').select('*').eq('user_id', uid).order('created_at', { ascending: true }),
        supabase.from('accounts').select('id, name').eq('user_id', uid),
      ]);
      const acct = {};
      (accRes.data || []).forEach((a) => { acct[a.id] = a.name; });
      const goals = (goalRes.data || []).map((g) => {
        const currency = g.currency || settings.currency;
        const nativeCurrent = Number(g.current_amount || 0);
        const nativeTarget = Number(g.target_amount || 0);
        const current = convert(nativeCurrent, currency, settings.currency);
        const target = convert(nativeTarget, currency, settings.currency);
        const done = !!g.is_completed || (nativeTarget > 0 && nativeCurrent >= nativeTarget);
        const months = done ? null : monthsLeft(g.deadline);
        return {
          id: g.id, name: g.name, icon: normalizeIcon(g.icon, 'target'), color: g.color || '168 76% 42%',
          current, target, done, currency, nativeCurrent, nativeTarget,
          deadline: g.deadline ? formatDate(g.deadline, 'medium') : null,
          rawDeadline: g.deadline || '',
          late: !done && !!g.deadline && daysUntil(g.deadline) < 0,
          perMo: months ? Math.ceil((target - current) / months) : null,
          linkedAccountId: g.linked_account_id || null,
          linkedAccountName: acct[g.linked_account_id] || null,
        };
      });
      setData({ goals });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, convert, settings.currency, setData]);

  useEffect(() => { load(); }, [load, tick]);

  const data = useMemo(() => {
    if (!all) return all;
    const goals = without(all.goals, gone);
    return { goals, totalCurrent: goals.reduce((s, g) => s + g.current, 0), totalTarget: goals.reduce((s, g) => s + g.target, 0) };
  }, [all, gone]);

  return { data, loading, error, reload: load };
}
