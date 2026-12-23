import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { c, hsl, ff, num, numText } from '../theme/tokens';
import { StatCard, Card, ProgressBar, Donut, Badge, Icon, Button, LinkButton, ListRow } from '../components';
import { Hero, HeroAmount } from '../components/Hero';
import { TxnRow } from '../components/TxnRow';
import { Reveal } from '../components/motion';
import { setFlightTarget, untilLanding } from '../lib/flight';
import { InsightsCard } from '../components/InsightsCard';
import Mascot from '../components/Mascot';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import { generateInsights } from '../lib/insights';
import { money, moneyCompact } from '../lib/format';
import { formatDate, daysUntil } from '../lib/date';
import { hasNotificationPermission, requestNotifPermission, syncNotifications } from '../lib/notifications';
import { useDashboardData } from '../hooks/useDashboardData';
import { useProfileInfo } from '../hooks/useProfileInfo';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useCelebration } from '../contexts/CelebrationContext';
import { useToast } from '../contexts/ToastContext';

const K = {
  checklist: 'pref_checklist_dismissed',
  email: 'pref_email_banner_dismissed',
  intent: 'pref_intent',
  reminders: 'pref_reminder_card_dismissed',
  worth: 'pref_net_worth_was_negative',
};
const remember = (key, value = 'true') => AsyncStorage.setItem(key, value).catch(() => {});

/** One request at a time: what it is, why, and one button. */
function Notice({ icon, tone, title, body, action, onPress, onDismiss }) {
  return (
    <View style={{ padding: 14, gap: 12, borderRadius: 14, borderWidth: 1, borderColor: c(tone, 0.4), backgroundColor: c(tone, 0.08) }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Icon name={icon} size={20} color={c(tone)} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{title}</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{body}</Text>
        </View>
        {onDismiss ? (
          <Pressable onPress={onDismiss} hitSlop={14} accessibilityRole="button" accessibilityLabel={`Dismiss: ${title}`}><Icon name="x" size={18} color={c('fgMuted')} /></Pressable>
        ) : null}
      </View>
      <Button size="sm" onPress={onPress} style={{ marginLeft: 32 }}>{action}</Button>
    </View>
  );
}

/** What is left to set up. Shows the next few steps, not a wall of ticks. */
function SetupCard({ steps, onDismiss }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <Card title="Finish setting up" action={<LinkButton onPress={onDismiss} tone={c('fgMuted')} label="Hide the setup list">Hide</LinkButton>}>
      <View style={{ gap: 6, paddingTop: 4, paddingBottom: 6 }}>
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`${done} of ${steps.length} done`}</Text>
        <ProgressBar value={(done / steps.length) * 100} />
      </View>
      {steps.filter((s) => !s.done).slice(0, 3).map((s) => (
        <Pressable key={s.label} onPress={s.onPress} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8, borderRadius: 10 }, pressed && { backgroundColor: c('surfaceHover') }]}>
          <Icon name={s.icon} size={18} color={c('primary')} />
          <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{s.label}</Text>
          <Icon name="chevronRight" size={16} color={c('fgMuted')} />
        </Pressable>
      ))}
    </Card>
  );
}

const STATUS = {
  safe: { tone: 'primary', badge: 'income', label: 'Comfortable', mascot: 'safe' },
  caution: { tone: 'warning', badge: 'warning', label: 'Careful', mascot: 'caution' },
  danger: { tone: 'expense', badge: 'expense', label: 'Short', mascot: 'steady' },
};

/** The number people open the app for. Tapping it shows the sum behind it. */
function SafeToSpend({ available, approx, m, onOpen, onAddAccount }) {
  if (available.status === 'new') {
    return (
      <Hero style={{ alignItems: 'center', gap: 8 }}>
        <Mascot name="hello" height={124} />
        <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg'), textAlign: 'center' }}>Your Safe to Spend shows here</Text>
        <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>{`${available.statusMessage}.`}</Text>
        <Button icon="plus" onPress={onAddAccount} style={{ alignSelf: 'center', marginTop: 4 }}>Add my balance</Button>
      </Hero>
    );
  }
  const s = STATUS[available.status] || STATUS.safe;
  const amount = `${approx}${m(available.availableToSpend)}`;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Safe to Spend, ${amount}. ${available.statusMessage}`} accessibilityHint="Shows how this is worked out" style={({ pressed }) => pressed && { opacity: 0.88 }}>
      <Hero tone={c(s.tone)}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <Text style={{ flexShrink: 1, fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>Safe to Spend</Text>
          <Badge variant={s.badge}>{s.label}</Badge>
        </View>
        <View ref={setFlightTarget} collapsable={false}>
          <HeroAmount value={available.availableToSpend} format={(n) => `${approx}${m(n)}`} color={c(s.tone)} size={40} wait={untilLanding} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={{ flex: 1, alignSelf: 'center' }}>
            <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.med, color: c('fg'), marginTop: 4 }}>
              {available.dailySafe > 0 ? `${m(available.dailySafe)} a day for ${available.daysRemaining} day${available.daysRemaining === 1 ? '' : 's'}` : available.statusMessage}
            </Text>
            {available.dailySafe > 0 ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{available.statusMessage}</Text> : null}
          </View>
          <Mascot name={s.mascot} height={88} watch />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: c('border') }}>
          <Text style={{ flex: 1, fontSize: 13, fontFamily: ff.semi, color: c('primary') }}>How this is worked out</Text>
          <Icon name="chevronRight" size={16} color={c('primary')} />
        </View>
      </Hero>
    </Pressable>
  );
}

const when = (date) => {
  const d = daysUntil(date);
  if (d < 0) return `Was due ${formatDate(date)}`;
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : formatDate(date);
};

export default function DashboardScreen({ onOpenTxn, onGoTab, onAdd }) {
  const { data, error, reload } = useDashboardData();
  const { settings } = useSettings();
  const { user, isEmailVerified, resendVerification } = useAuth();
  const { canWrite, trialEligible, presentPaywall, loading: entLoading } = useEntitlement();
  const { celebrate } = useCelebration();
  const { show } = useToast();
  const { name } = useProfileInfo();
  const [prefs, setPrefs] = useState(null);
  const [canRemind, setCanRemind] = useState(true);
  const cur = settings.currency;
  const m = (n) => money(n, { currency: cur });
  const mc = (n) => moneyCompact(n, cur);
  const go = (route) => onGoTab && onGoTab(route);

  useEffect(() => {
    AsyncStorage.multiGet([K.checklist, K.email, K.intent, K.reminders])
      .then((pairs) => setPrefs(Object.fromEntries(pairs))).catch(() => setPrefs({}));
    hasNotificationPermission().then(setCanRemind).catch(() => {});
  }, []);
  const dismiss = (key) => { setPrefs((p) => ({ ...p, [key]: 'true' })); remember(key); };

  // Once ever, and only for someone who climbed out of the red: it used to fire
  // for every new person who typed a balance above zero.
  const balance = data?.balance;
  useEffect(() => {
    if (balance == null) return;
    AsyncStorage.getItem(K.worth).then((was) => {
      if (was === 'done') return;
      if (balance < 0) remember(K.worth, 'yes');
      else if (was === 'yes' && balance > 0) { remember(K.worth, 'done'); celebrate('You now own more than you owe.'); }
    }).catch(() => {});
  }, [balance]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const { accountCount, totalIncome, totalExpenses, net, categories, totalBudget, budgetSpent, txns, available, multiCurrency, everLogged, has } = data;
  const approx = multiCurrency ? '≈ ' : '';

  const intents = String(prefs?.[K.intent] || '').split(',').filter(Boolean);
  const steps = [
    { label: 'Add an account', icon: 'wallet', done: accountCount > 0, onPress: () => go('accounts') },
    { label: 'Log something you spent', icon: 'receipt', done: everLogged, onPress: () => onAdd && onAdd() },
    { label: 'Add your pay', icon: 'banknote', done: has.pay || totalIncome > 0, onPress: () => go('upcoming') },
    { label: 'Add a bill', icon: 'calendar', done: has.bill, onPress: () => go('upcoming') },
    intents.includes('debt') && { label: 'Add what you owe', icon: 'creditCard', done: has.debt, onPress: () => go('debts') },
    intents.includes('save') && { label: 'Set a savings goal', icon: 'target', done: has.goal, onPress: () => go('goals') },
    { label: 'Set a budget', icon: 'pieChart', done: totalBudget > 0, onPress: () => go('budget') },
  ].filter(Boolean);

  const askReminders = async () => {
    const ok = await requestNotifPermission();
    setCanRemind(ok);
    dismiss(K.reminders);
    if (ok) { syncNotifications(user?.id).catch(() => {}); show('Bill reminders are on', { icon: 'bell' }); }
  };
  const resend = async () => {
    const { error: e } = await resendVerification();
    Alert.alert(e ? 'Not sent' : 'Email sent', e ? 'Please try again in a minute.' : 'Open the link in your inbox to confirm your address.');
  };

  // At most one of these at a time, the most important first.
  let notice = null;
  if (!prefs) notice = null;
  else if (!entLoading && !canWrite) {
    notice = <Notice icon="lock" tone="primary" title={trialEligible ? 'Start your free trial to add entries' : 'Subscribe to add entries'} body={trialEligible ? 'You can look around now. Adding and editing needs a plan, and the first 7 days are free.' : 'Everything you saved is still here to read.'} action={trialEligible ? 'Try 7 days free' : 'See plans'} onPress={() => presentPaywall('read_only_banner')} />;
  } else if (!isEmailVerified && prefs[K.email] !== 'true') {
    notice = <Notice icon="mail" tone="warning" title="Confirm your email" body="Without it, you can’t reset a forgotten password." action="Send the link again" onPress={resend} onDismiss={() => dismiss(K.email)} />;
  } else if (has.bill && !canRemind && prefs[K.reminders] !== 'true') {
    notice = <Notice icon="bell" tone="primary" title="Get a reminder before bills are due" body="The day before, on this phone. Nothing else unless you ask for it." action="Turn on reminders" onPress={askReminders} onDismiss={() => dismiss(K.reminders)} />;
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (name || '').trim().split(' ')[0];

  const next = [
    ...available.unpaidBillsList,
    ...(available.lines.find((l) => l.key === 'recurring')?.items || []),
    ...available.expectedIncomeList.map((x) => ({ ...x, income: true })),
  ].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3);

  const spentIn = categories.filter((k) => k.total > 0);
  const totalSpent = spentIn.reduce((s, k) => s + k.total, 0);
  const budgets = categories.filter((k) => k.budget > 0);

  return (
    <Reveal y={6} style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Text accessibilityRole="header" numberOfLines={2} style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{`${greeting}${firstName ? `, ${firstName}` : ''}`}</Text>

      <SafeToSpend available={available} approx={approx} m={m} onOpen={() => go('safe-to-spend')} onAddAccount={() => go('accounts')} />

      {notice}
      {prefs && prefs[K.checklist] !== 'true' && steps.some((s) => !s.done) ? <SetupCard steps={steps} onDismiss={() => dismiss(K.checklist)} /> : null}

      {next.length ? (
        <Card title="Coming up" padded={false} action={<LinkButton onPress={() => go('upcoming')} label="See everything coming up">See all</LinkButton>}>
          {next.map((x, i) => (
            <ListRow key={`${x.name}-${x.date}-${i}`} icon={x.income ? 'banknote' : 'calendar'} iconColor={x.income ? c('income') : c('fgMuted')} title={x.name} subtitle={when(x.date)}
              right={`${x.income ? '+' : ''}${m(x.amount)}`} accent={x.income ? 'income' : daysUntil(x.date) < 0 ? 'problem' : undefined} onPress={() => go('upcoming')} last={i === next.length - 1} />
          ))}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatCard label="In this month" variant="income" amount={totalIncome} format={(n) => `${approx}${mc(n)}`} onPress={() => go('reports')} />
        <StatCard label="Out this month" variant="expense" amount={totalExpenses} format={(n) => `${approx}${mc(n)}`} subtitle={totalIncome > 0 ? `${net >= 0 ? `${mc(net)} kept` : `${mc(-net)} more than in`}` : undefined} onPress={() => go('reports')} />
      </View>

      <InsightsCard insights={generateInsights(data)} />

      {budgets.length ? (
        <Card title="Budgets" action={<LinkButton onPress={() => go('budget')} label="Open budgets">See all</LinkButton>}>
          <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2, marginBottom: 12 }}>{`${mc(budgetSpent)} of ${mc(totalBudget)} used`}</Text>
          <View style={{ gap: 14 }}>
            {[...budgets].sort((a, b) => b.total / b.budget - a.total / a.budget).slice(0, 4).map((k) => {
              const pct = Math.round((k.total / k.budget) * 100);
              const over = k.total > k.budget;
              return (
                <View key={k.id} accessible accessibilityLabel={`${k.name}, ${pct}% of the limit used`} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{k.name}</Text>
                    <Text style={[numText(' left'), { fontSize: 13, color: over ? c('expense') : c('fgMuted') }]}>{over ? `${mc(k.total - k.budget)} over` : `${mc(k.budget - k.total)} left`}</Text>
                  </View>
                  <ProgressBar value={pct} color={over ? c('expense') : pct > 80 ? c('warning') : hsl(k.color)} />
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}

      {spentIn.length ? (
        <Card title="Where it went" action={<LinkButton onPress={() => go('reports')} label="Open reports">Reports</LinkButton>}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', paddingTop: 8 }}>
            <Donut segments={spentIn.map((k) => ({ color: k.color, share: k.total / totalSpent }))} size={104} />
            <View style={{ flex: 1, gap: 8 }}>
              {spentIn.slice(0, 4).map((k) => (
                <View key={k.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: hsl(k.color) }} />
                  <Text style={{ flex: 1, fontSize: 13, fontFamily: ff.reg, color: c('fg') }} numberOfLines={1}>{k.name}</Text>
                  <Text style={[num(600), { fontSize: 13, color: c('fg') }]}>{mc(k.total)}</Text>
                </View>
              ))}
              {spentIn.length > 4 ? <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`and ${spentIn.length - 4} more`}</Text> : null}
            </View>
          </View>
        </Card>
      ) : null}

      <Card title="Latest" padded={false} action={txns.length ? <LinkButton onPress={() => go('log')} label="See all activity">See all</LinkButton> : null}>
        {txns.length ? txns.map((t, i) => (
          <TxnRow key={t.id} txn={t} currency={cur} showDate last={i === txns.length - 1} onPress={() => onOpenTxn && onOpenTxn(t)} />
        )) : (
          <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), padding: 16, paddingTop: 6 }}>{everLogged ? 'Nothing in the last two months. Tap + to add something.' : 'Nothing yet. Tap + when you spend something.'}</Text>
        )}
      </Card>

      <Card padded={false}>
        <ListRow icon="messageCircle" iconColor={c('primary')} title="Ask the money coach" subtitle="Can I afford it? Where did it go?" onPress={() => go('coach')} last />
      </Card>
    </Reveal>
  );
}
