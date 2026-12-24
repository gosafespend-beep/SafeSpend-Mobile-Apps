import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { realName, shownName, initialsFrom } from '../lib/displayName';

export function useProfileInfo() {
  const { user } = useAuth();
  const { settings } = useSettings();
  // Plan comes from the single entitlement source of truth — no separate fetch,
  // so the profile badge can never disagree with the paywall / gating.
  const { planLabel } = useEntitlement();

  const meta = user?.user_metadata || {};
  const [saved, setSaved] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(meta.avatar_url || null);
  const email = user?.email || '';
  const real = realName({ saved, meta, email });
  const name = shownName(real, email);

  const reload = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from('profiles').select('display_name, avatar_url').eq('user_id', user.id).maybeSingle();
    if (data?.display_name) setSaved(data.display_name);
    if (data?.avatar_url) setAvatarUrl(data.avatar_url);
  }, [user]);

  useEffect(() => { reload(); }, [reload]);

  return {
    name,
    realName: real, // '' when all we have is an email address
    email,
    initials: initialsFrom(name),
    avatarUrl,
    plan: planLabel,
    currency: settings.currency,
    reload,
  };
}
