import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { toLocalISODate } from './date';
import { queryAll } from './query';
import { safeToSpendQueries, assembleSafeToSpend } from './safeToSpend';
import { money } from './format';
import { hasNotificationPermission } from './notifications';
import { merchantKey } from './merchantRules';

// Turns the intelligence the app already computes into things the user actually
// feels: a predicted month-end shortfall, an unusual charge, and newly-detected
// recurring subscriptions. Runs on app open (like checkBudgetAlerts), fires local
// notifications, and de-dupes via AsyncStorage so nothing nags twice.
//
// Called from RootNavigator with the live FX converter + display currency so
// multi-currency users get correct totals.

const STATE_KEY = 'proactive_alert_state';
const keyOf = (s) => merchantKey(s); // same normalizer as subscription detection

export async function checkProactiveAlerts(userId, { currency = 'USD', convert = (a) => a, enabled = true } = {}) {
  if (!userId || !enabled) return 0;
  try {
    const now = new Date();
    const y = now.getFullYear(); const mo = now.getMonth();
    const monthKey = `${y}-${String(mo + 1).padStart(2, '0')}`;
    const todayISO = toLocalISODate(now);
    const curMonthStart = toLocalISODate(new Date(y, mo, 1));
    const subSince = toLocalISODate(new Date(y, mo - 4, 1));

    if (!(await hasNotificationPermission())) return 0;
    const results = await queryAll(safeToSpendQueries(userId, now));
    const { available, trail, acctCvt: cvt } = assembleSafeToSpend(results, { convert, currency, now });
    const fmt = (n) => money(n, { currency, cents: false });

    const raw = await AsyncStorage.getItem(STATE_KEY);
    let state = raw ? JSON.parse(raw) : {};
    if (state.month !== monthKey) state = { month: monthKey, shortfall: false, anomalies: {}, knownSubs: state.knownSubs || [] };
    if (!state.knownSubs) state.knownSubs = [];

    const fire = async (id, title, body, data) => {
      await Notifications.scheduleNotificationAsync({ content: { title, body, data: { type: 'proactive', ...data } }, trigger: null }).catch(() => {});
    };
    let fired = 0;

    // 1. Predicted month-end shortfall (once per month).
    if (!state.shortfall && (available.status === 'danger' || available.onPaceToOverspend)) {
      const body = available.status === 'danger'
        ? `Bills and other commitments this month are ${fmt(Math.abs(available.availableToSpend))} more than you have. Tap to see what’s in it.`
        : `At your usual pace you’ll run short before the month ends. About ${fmt(available.dailySafe)} a day keeps you on track.`;
      await fire('shortfall', available.status === 'danger' ? 'You may be short this month' : 'Spending a little fast', body, { screen: 'home' });
      state.shortfall = true; fired += 1;
    }

    // 2. Unusual charge today — a single expense far above its category's trailing norm.
    const byCat = {}; const counts = {};
    trail.filter((e) => e.date < curMonthStart).forEach((e) => {
      const k = e.category || 'Uncategorized';
      byCat[k] = (byCat[k] || 0) + cvt(e.amount, e.account_id); counts[k] = (counts[k] || 0) + 1;
    });
    const todays = trail.filter((e) => e.date === todayISO);
    for (const e of todays) {
      const k = e.category || 'Uncategorized';
      const n = counts[k] || 0;
      if (n < 3) continue; // need history to call something "unusual"
      const avg = byCat[k] / n;
      const amt = cvt(e.amount, e.account_id);
      const sig = `${e.created_at || e.date}:${Math.round(amt)}`;
      if (amt >= avg * 2.5 && !state.anomalies[sig]) {
        await fire('anomaly', 'Bigger than usual', `${fmt(amt)} on ${e.note || k} is well above your usual ${k} spend.`, { screen: 'log' });
        state.anomalies[sig] = true; fired += 1;
        if (fired >= 3) break; // don't flood on a busy day
      }
    }

    // 3. Newly-detected subscription (monthly cadence, consistent amount, 2+ hits).
    const groups = {};
    trail.filter((e) => e.date >= subSince).forEach((e) => {
      const k = keyOf(e.note || e.category); if (!k) return;
      (groups[k] = groups[k] || []).push({ amount: cvt(e.amount, e.account_id), date: e.date, label: e.note || e.category });
    });
    const known = new Set(state.knownSubs);
    const newlyKnown = [];
    Object.entries(groups).forEach(([k, txns]) => {
      if (txns.length < 2) return;
      const amts = txns.map((t) => t.amount).sort((a, b) => a - b);
      const med = amts[Math.floor(amts.length / 2)];
      if (med <= 0 || !amts.every((a) => Math.abs(a - med) <= med * 0.2)) return;
      const days = txns.map((t) => new Date(t.date + 'T00:00:00').getTime()).sort((a, b) => a - b);
      let gap = 0; for (let i = 1; i < days.length; i++) gap += (days[i] - days[i - 1]) / 86400000;
      const avgGap = gap / (days.length - 1);
      if (avgGap < 20 || avgGap > 40) return;
      newlyKnown.push(k);
      if (!known.has(k) && state.knownSubs.length > 0 && fired < 4) {
        // Only alert once we have a baseline of known subs (avoid a first-run flood).
        fire('sub', 'Possible subscription', `Looks like ${txns[txns.length - 1].label} (~${fmt(med)}/mo) repeats every month. Track it?`, { screen: 'subscriptions' });
        fired += 1;
      }
    });
    // Union so first run seeds the baseline silently; later runs only alert on truly new ones.
    state.knownSubs = Array.from(new Set([...state.knownSubs, ...newlyKnown]));

    await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
    return fired;
  } catch {
    return 0;
  }
}
