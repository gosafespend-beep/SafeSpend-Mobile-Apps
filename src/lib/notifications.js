import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { toLocalISODate } from './date';
import { queryAll } from './query';
import { billAppliesTo, dueDayIn } from './billSchedule';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

const CHANNEL = 'reminders';
const makeChannel = () => (Platform.OS === 'android'
  ? Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {})
  : Promise.resolve());

/**
 * May we notify? Only LOOKS; never shows the system prompt. Background work
 * used to ask here, so the prompt appeared at sign-in with no explanation. The
 * one place that asks is requestNotifPermission(), after the person taps yes.
 */
export async function hasNotificationPermission() {
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return false;
  await makeChannel();
  return true;
}

/**
 * Ask for permission, in answer to a tap. Reports *why* it failed, so the UI can
 * offer a recovery path. `blocked: true` means the OS won't show the prompt
 * again (the user must re-enable in system settings).
 */
export async function requestNotifPermission() {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.status === 'granted') return { granted: true, blocked: false };
  const res = await Notifications.requestPermissionsAsync();
  await makeChannel();
  return { granted: res.status === 'granted', blocked: res.status !== 'granted' && res.canAskAgain === false };
}

// One-off "come back and finish" nudge ~24h after onboarding, cancelled the
// moment the user logs their first transaction. Best-effort (needs permission).
const ACTIVATION_NUDGE_ID = 'activation-nudge';

export async function scheduleActivationNudge() {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    await Notifications.cancelScheduledNotificationAsync(ACTIVATION_NUDGE_ID).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: ACTIVATION_NUDGE_ID,
      content: {
        title: 'Finish setting up SafeSpend',
        body: 'Log one thing you spent today. It takes a few seconds.',
        data: { type: 'activation' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 24 * 60 * 60 },
    });
  } catch {
    /* best-effort */
  }
}

export async function cancelActivationNudge() {
  await Notifications.cancelScheduledNotificationAsync(ACTIVATION_NUDGE_ID).catch(() => {});
}

function monthBounds(d = new Date()) {
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const iso = toLocalISODate;
  return { start: iso(start), end: iso(end) };
}

/**
 * Which bill reminders to schedule: 9am the day before each instalment this
 * month and next, skipping ones already paid. `paid` holds "billId:year:month".
 */
export function billReminderPlan(bills, paid, now = new Date()) {
  const plan = [];
  [0, 1].forEach((offset) => {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const y = first.getFullYear();
    const mo = first.getMonth();
    bills.forEach((b) => {
      if (b.is_active === false || !billAppliesTo(b, y, mo) || paid.has(`${b.id}:${y}:${mo}`)) return;
      const at = new Date(y, mo, dueDayIn(b, y, mo) - 1, 9, 0, 0);
      if (at > now) plan.push({ billId: b.id, name: b.name, at });
    });
  });
  return plan;
}

/**
 * The scheduler for bill reminders and the weekly summary, each honouring its
 * setting. Reads everything first: if a read fails, what was already scheduled
 * stays as it is. Never prompts, and leaves the activation nudge alone.
 */
export async function syncNotifications(userId) {
  if (!(await hasNotificationPermission())) return 0;
  const now = new Date();
  const [prefsRes, billsRes, statusRes] = await queryAll([
    supabase.from('notification_preferences').select('bill_reminders, weekly_summary').eq('user_id', userId).maybeSingle(),
    supabase.from('bills').select('id, name, due_day, is_active, created_at').eq('user_id', userId).eq('is_active', true),
    supabase.from('bill_statuses').select('bill_id, month, year').eq('user_id', userId).eq('is_paid', true).gte('year', now.getFullYear()),
  ]);
  const prefs = prefsRes.data;
  const paid = new Set((statusRes.data || []).map((s) => `${s.bill_id}:${s.year}:${s.month}`));

  const existing = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(existing.filter((n) => n.identifier !== ACTIVATION_NUDGE_ID)
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));

  let scheduled = 0;
  if (!prefs || prefs.bill_reminders !== false) {
    for (const r of billReminderPlan(billsRes.data || [], paid, now)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: `${r.name} is due tomorrow`, body: 'Tap to see it, or mark it as paid.', data: { billId: r.billId } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      }).catch(() => {});
      scheduled += 1;
    }
  }
  if (!prefs || prefs.weekly_summary !== false) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Your week in money', body: 'See last week’s spending and what’s Safe to Spend now.', data: { type: 'weekly_summary' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 2, hour: 9, minute: 0, channelId: CHANNEL }, // 1=Sun … 2=Mon
    }).catch(() => {});
    scheduled += 1;
  }
  return scheduled;
}

/** Where tapping a notification should land: { route, add } or null. */
export function destinationFor(data) {
  if (!data) return null;
  if (data.billId) return { route: 'upcoming' };
  if (data.type === 'activation') return { route: 'home', add: true };
  if (data.type === 'weekly_summary') return { route: 'reports' };
  if (data.type === 'budget_alert') return { route: 'budget' };
  if (data.type === 'proactive') return { route: { home: 'safe-to-spend', log: 'log', subscriptions: 'upcoming' }[data.screen] || 'home' };
  return null;
}

/** Calls back for taps while running AND for the tap that opened the app. */
export function onNotificationTap(callback) {
  let last = null;
  const handle = (response) => {
    const id = response?.notification?.request?.identifier;
    if (!response || (id && id === last)) return;
    last = id;
    const to = destinationFor(response.notification?.request?.content?.data);
    if (to) callback(to);
  };
  Notifications.getLastNotificationResponseAsync().then((r) => {
    handle(r);
    if (r && Notifications.clearLastNotificationResponseAsync) Notifications.clearLastNotificationResponseAsync().catch(() => {});
  }).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

/**
 * On app open: if any budgeted category is at/over its limit this month and we
 * haven't already alerted for it this month, fire an immediate local notification.
 * Honors the budget_alerts preference. State is tracked in AsyncStorage to avoid spam.
 */
export async function checkBudgetAlerts(userId, { currency = 'USD', convert = (a) => a } = {}) {
  if (!(await hasNotificationPermission())) return 0;
  const { data: prefs } = await supabase
    .from('notification_preferences').select('budget_alerts').eq('user_id', userId).maybeSingle();
  const enabled = prefs ? prefs.budget_alerts !== false : true;
  if (!enabled) return 0;

  const { start, end } = monthBounds();
  const monthKey = start.slice(0, 7); // YYYY-MM

  const [{ data: cats }, { data: budgets }, { data: expenses }, { data: accounts }] = await queryAll([
    supabase.from('categories').select('id, name').eq('user_id', userId),
    supabase.from('budgets').select('category_id, monthly_limit, currency').eq('user_id', userId),
    supabase.from('expenses').select('amount, category, account_id').eq('user_id', userId).gte('date', start).lt('date', end),
    supabase.from('accounts').select('id, currency').eq('user_id', userId),
  ]);
  if (!budgets || budgets.length === 0) return 0;

  // Convert each expense from its account's currency so multi-currency users get
  // correct budget totals (a no-op for single-currency).
  const acctCur = {}; (accounts || []).forEach((a) => { acctCur[a.id] = a.currency; });
  const cvt = (amt, accId) => convert(Number(amt || 0), acctCur[accId] || currency, currency);

  const nameById = {};
  (cats || []).forEach((c) => { nameById[c.id] = c.name; });
  // Resolve legacy category ids → names so alert spend matches the Budget screen.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const catName = (v) => (UUID_RE.test(v || '') && nameById[v] ? nameById[v] : (v || 'Uncategorized'));
  const spentByName = {};
  (expenses || []).forEach((e) => { const k = catName(e.category); spentByName[k] = (spentByName[k] || 0) + cvt(e.amount, e.account_id); });

  const raw = await AsyncStorage.getItem('budget_alert_state');
  const state = raw ? JSON.parse(raw) : {};
  if (state.month !== monthKey) { state.month = monthKey; state.alerted = {}; }

  let fired = 0;
  for (const b of budgets) {
    const name = nameById[b.category_id];
    const limit = convert(Number(b.monthly_limit || 0), b.currency || currency, currency);
    if (!name || limit <= 0) continue;
    const spent = spentByName[name] || 0;
    const pct = (spent / limit) * 100;
    const level = pct > 100 ? 'over' : pct >= 90 ? 'near' : null;
    if (!level) continue;
    if (state.alerted[b.category_id] === level) continue; // already told them at this level
    await Notifications.scheduleNotificationAsync({
      content: {
        title: level === 'over' ? `Over budget: ${name}` : `Almost over: ${name}`,
        body: level === 'over'
          ? `You've exceeded your ${name} budget this month.`
          : `You're at ${Math.round(pct)}% of your ${name} budget.`,
        data: { type: 'budget_alert', categoryId: b.category_id },
      },
      trigger: null, // immediate
    }).catch(() => {});
    state.alerted[b.category_id] = level;
    fired += 1;
  }
  await AsyncStorage.setItem('budget_alert_state', JSON.stringify(state));
  return fired;
}
