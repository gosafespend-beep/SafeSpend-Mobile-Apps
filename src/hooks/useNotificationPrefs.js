import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryOne, mustSucceed } from '../lib/query';
import { useAuth } from '../contexts/AuthContext';

const DEFAULTS = { bill_reminders: true, budget_alerts: true, weekly_summary: true, marketing_emails: false };

/** The four notification_preferences columns. `toggle` rejects when it fails. */
export function useNotificationPrefs() {
  const { user } = useAuth();
  const uid = user?.id;
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const row = await queryOne(supabase.from('notification_preferences')
        .select('bill_reminders, budget_alerts, weekly_summary, marketing_emails')
        .eq('user_id', uid).maybeSingle());
      setPrefs({ ...DEFAULTS, ...(row || {}) });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid]);

  useEffect(() => { load(); }, [load]);

  const toggle = useCallback(async (key) => {
    if (!uid || !prefs) return;
    const value = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: value })); // show it at once
    try {
      // Only the switch that moved: the others may have changed on the web.
      await mustSucceed(supabase.from('notification_preferences').upsert({ user_id: uid, [key]: value }, { onConflict: 'user_id' }));
    } catch (e) {
      setPrefs((p) => ({ ...p, [key]: !value }));
      throw e;
    }
  }, [uid, prefs]);

  return { prefs: prefs || DEFAULTS, loaded: !!prefs, loading, error, reload: load, toggle };
}
