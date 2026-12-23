import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { setDefaultCents, setHideBalances as applyHideBalances } from '../lib/format';
import { setDateFormat, setWeekStart } from '../lib/date';
import { applyThemeMode } from '../theme/tokens';
import { guessDateFormat, dateFormatFrom } from '../lib/locale';

// 'system' resolves to the device color scheme; anything else is taken literally.
function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
}

// The keyboard, the calendar and system questions follow the app, not the phone.
function matchSystem(pref) {
  try { Appearance.setColorScheme(pref === 'light' || pref === 'dark' ? pref : null); } catch { /* cosmetic */ }
}

const SettingsContext = createContext(undefined);

const DEFAULTS = {
  currency: 'USD', dateFormat: guessDateFormat(), theme: 'dark', showCents: true,
  startOfWeek: 'sunday',
  hideBalances: false, budgetRollover: false,
};
const SHOW_CENTS_KEY = 'pref_show_cents';
const START_OF_WEEK_KEY = 'pref_start_of_week';
const HIDE_BALANCES_KEY = 'pref_hide_balances';
const BUDGET_ROLLOVER_KEY = 'pref_budget_rollover';
const savedKeyFor = (userId) => `settings:${userId}`;

// Mirror of the web app's convention: a user_settings row existing == onboarded.
export function SettingsProvider({ children }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState(DEFAULTS);
  const [isOnboardingComplete, setOnboarded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [themeVersion, setThemeVersion] = useState(0); // bump forces a themed re-render

  const apply = useCallback((s) => {
    setSettings(s);
    setDefaultCents(s.showCents);
    applyHideBalances(s.hideBalances);
    setDateFormat(s.dateFormat);
    setWeekStart(s.startOfWeek);
    matchSystem(s.theme);
    applyThemeMode(resolveTheme(s.theme));
    setThemeVersion((v) => v + 1);
  }, []);

  // Follow the OS light/dark switch while the user is on "system".
  useEffect(() => {
    const sub = Appearance.addChangeListener(() => {
      if (settings.theme !== 'light' && settings.theme !== 'dark') {
        applyThemeMode(resolveTheme(settings.theme));
        setThemeVersion((v) => v + 1);
      }
    });
    return () => sub.remove();
  }, [settings.theme]);

  /*
   * A settings row existing is what "finished setup" means, so a FAILED read
   * must never be mistaken for a missing row: that sent existing users back
   * through onboarding whenever they opened the app without a connection.
   *
   * The last good row is kept on the device per user. It opens the app at once,
   * online or not, and the server copy then corrects it. With no saved copy and
   * no connection we say so (`loadFailed`) instead of guessing.
   */
  const reload = useCallback(async () => {
    setLoadFailed(false);
    if (!user) { apply(DEFAULTS); setOnboarded(false); setLoading(false); return; }
    const uid = user.id;
    const [storedCents, storedSow, storedHide, storedRollover, savedRaw] = await Promise.all(
      [SHOW_CENTS_KEY, START_OF_WEEK_KEY, HIDE_BALANCES_KEY, BUDGET_ROLLOVER_KEY, savedKeyFor(uid)]
        .map((k) => AsyncStorage.getItem(k).catch(() => null)),
    );
    const local = {
      showCents: storedCents == null ? true : storedCents === 'true',
      startOfWeek: storedSow === 'monday' ? 'monday' : 'sunday',
      hideBalances: storedHide === 'true',
      budgetRollover: storedRollover === 'true',
    };
    const fromRow = (row) => ({
      ...DEFAULTS, ...local,
      currency: row.currency || 'USD',
      dateFormat: dateFormatFrom(row.date_format),
      theme: row.theme || 'dark',
    });
    let saved = null;
    try { saved = savedRaw ? JSON.parse(savedRaw) : null; } catch { saved = null; }
    if (saved) { apply(fromRow(saved)); setOnboarded(true); setLoading(false); }

    const { data, error } = await supabase.from('user_settings').select('currency, date_format, theme').eq('user_id', uid).maybeSingle();
    if (error) {
      if (!saved) { apply({ ...DEFAULTS, ...local }); setLoadFailed(true); }
      setLoading(false);
      return;
    }
    if (data) {
      apply(fromRow(data));
      setOnboarded(true);
      AsyncStorage.setItem(savedKeyFor(uid), JSON.stringify(data)).catch(() => {});
    } else {
      apply({ ...DEFAULTS, ...local });
      setOnboarded(false);
      AsyncStorage.removeItem(savedKeyFor(uid)).catch(() => {});
    }
    setLoading(false);
  }, [user?.id, apply]); // eslint-disable-line react-hooks/exhaustive-deps

  // A different person signing in must wait for their own settings.
  useEffect(() => { setLoading(true); reload(); }, [reload]);

  const completeOnboarding = useCallback(async (currency = 'USD') => {
    if (!user) return { error: new Error('Not signed in') };
    const { error } = await supabase.from('user_settings').upsert({ user_id: user.id, currency }, { onConflict: 'user_id' });
    if (!error) {
      setSettings((s) => ({ ...s, currency }));
      setOnboarded(true);
      AsyncStorage.setItem(savedKeyFor(user.id), JSON.stringify({ currency })).catch(() => {});
    }
    return { error };
  }, [user]);

  // Persist a DB-backed preference (currency / date_format / theme). Shown at
  // once, and put back if the server did not take it, so a row never claims a
  // setting that will be gone next time.
  const updateSetting = useCallback(async (patch) => {
    if (!user) return { error: new Error('Not signed in') };
    const before = settings;
    const next = { ...settings, ...patch };
    apply(next);
    const { error } = await supabase.from('user_settings').upsert(
      { user_id: user.id, currency: next.currency, date_format: next.dateFormat, theme: next.theme },
      { onConflict: 'user_id' },
    );
    if (error) apply(before);
    else AsyncStorage.setItem(savedKeyFor(user.id), JSON.stringify({ currency: next.currency, date_format: next.dateFormat, theme: next.theme })).catch(() => {});
    return { error };
  }, [user, settings, apply]);

  const setShowCents = useCallback(async (v) => {
    setSettings((s) => ({ ...s, showCents: v }));
    setDefaultCents(v);
    await AsyncStorage.setItem(SHOW_CENTS_KEY, v ? 'true' : 'false');
  }, []);

  // Start of week is a client-only preference (no DB column), mirroring the web app.
  const setStartOfWeek = useCallback(async (v) => {
    setSettings((s) => ({ ...s, startOfWeek: v }));
    setWeekStart(v);
    setThemeVersion((x) => x + 1); // calendars read it at render
    await AsyncStorage.setItem(START_OF_WEEK_KEY, v);
  }, []);

  // Privacy mode — masks amounts everywhere; bump themeVersion so the whole tree re-renders.
  const setHideBalances = useCallback(async (v) => {
    setSettings((s) => ({ ...s, hideBalances: v }));
    applyHideBalances(v);
    setThemeVersion((x) => x + 1);
    await AsyncStorage.setItem(HIDE_BALANCES_KEY, v ? 'true' : 'false');
  }, []);

  // Envelope rollover — carry each category's unused (or overspent) budget into
  // the next month. Client-only preference (no DB column), like start-of-week.
  const setBudgetRollover = useCallback(async (v) => {
    setSettings((s) => ({ ...s, budgetRollover: v }));
    await AsyncStorage.setItem(BUDGET_ROLLOVER_KEY, v ? 'true' : 'false');
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, loading, loadFailed, isOnboardingComplete, completeOnboarding, updateSetting, setShowCents, setStartOfWeek, setHideBalances, setBudgetRollover, reload, themeVersion }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (ctx === undefined) throw new Error('useSettings must be used within a SettingsProvider');
  return ctx;
}
