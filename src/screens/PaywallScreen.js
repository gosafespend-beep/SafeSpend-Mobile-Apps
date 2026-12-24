import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, Pressable, Alert, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { c, ff, num, alpha } from '../theme/tokens';
import { Button, Icon, Badge, LinkButton } from '../components';
import Mascot from '../components/Mascot';
import { formatDate } from '../lib/date';
import Confetti from '../components/Confetti';
import { useSubscription } from '../hooks/useSubscription';
import { PLAN_NAME } from '../lib/planInfo';
import { Facts } from '../components/Hero';
import { parsePrice, formatLikePrice, money } from '../lib/format';
import { track } from '../lib/analytics';
import { haptics } from '../lib/haptics';
import { STORE_NAME, STORE_NAME_CAP, STORE_ACCOUNT } from '../lib/revenuecat';

const TERMS_URL = 'https://gosafespend.com/terms-of-service';
const PRIVACY_URL = 'https://gosafespend.com/privacy-policy';
const TRIAL_DAYS = 7;

// Say what the person was trying to do when this opened, not a generic pitch.
const SOURCE_COPY = {
  add_txn: { title: 'Add what you spend', sub: 'A plan lets you add entries, so your Safe to Spend stays right.' },
  scan: { title: 'Scan that receipt', sub: 'Take a photo and the amount, shop and category are filled in for you.' },
  read_only_banner: { title: 'Pick up where you left off', sub: 'Everything you saved is still here. A plan lets you add and change things again.' },
  onboarding: { title: 'Keep your number up to date', sub: 'A plan lets you add what you spend, so your Safe to Spend stays right.' },
  coach: { title: 'Ask about your own money', sub: 'The money coach answers from your numbers.' },
  mark_paid: { title: 'Tick off that bill', sub: 'A plan lets you mark bills as paid and keeps your balances right.' },
  settings: { title: 'SafeSpend Premium', sub: 'Everything the app can do, on every device you use.' },
};
const CHANGE_COPY = { title: 'Make that change', sub: 'A plan lets you add and change things. Looking at your data and exporting it stays free.' };

// The answers from the welcome screens, joined with commas when there are several.
const INTENT_PITCH = {
  overspend: 'Stop overspending',
  save: 'Reach your goal',
  debt: 'Pay off what you owe',
  track: 'See where it all goes',
};

const VALUE_PROPS = [
  { icon: 'wallet', text: 'Add as much as you like, and always know what is safe to spend' },
  { icon: 'camera', text: 'Read receipts and bank statements from a photo or file' },
  { icon: 'messageCircle', text: 'Ask the money coach about your own numbers' },
  { icon: 'barChart', text: 'See the next six months, and a warning before money runs out' },
  { icon: 'target', text: 'Bills, budgets, goals and debts, in any currency' },
];

function TimelineRow({ icon, day, text, last, tone }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ alignItems: 'center', width: 28 }}>
        <View style={{ width: 28, height: 28, borderRadius: 9999, backgroundColor: alpha(tone, 0.16), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={14} color={tone} />
        </View>
        {!last ? <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: alpha(tone, 0.25), marginVertical: 2 }} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 12 }}>
        <Text style={{ fontSize: 13, fontFamily: ff.semi, color: c('fg') }}>{day}</Text>
        <Text style={{ fontFamily: ff.reg, fontSize: 13, color: c('fgMuted'), marginTop: 1, lineHeight: 19 }}>{text}</Text>
      </View>
    </View>
  );
}

export default function PaywallScreen({ source = 'settings', onClose }) {
  const [plan, setPlan] = useState('annual');
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(0); // confetti trigger + success flag
  const {
    isPremium, isTrialing, planType, currentPeriodEnd, prices, trialEligible,
    subscribe, cancel, restore, managedByStore, store, appTrial, appTrialEnds, canPurchase, loading: entLoading,
  } = useSubscription();

  // The 7-day free trial is configured on the ANNUAL plan only — never advertise
  // it on monthly, and never to someone who's already used it.
  // While entitlement/offerings are still loading, assume the store is fine so
  // the CTA doesn't flash "unavailable"; only degrade once we KNOW there's
  // nothing purchasable (missing store key or no offering configured).
  const storeReady = entLoading || canPurchase;

  // Someone in the free days that come with an account can still pick a plan.
  const owns = isPremium && !appTrial;
  const trialOnAnnual = trialEligible && !owns && storeReady;
  const trialForSelected = trialOnAnnual && plan === 'annual';
  const justPurchased = celebrate > 0;
  const baseCopy = SOURCE_COPY[source] || CHANGE_COPY;

  // When the paywall opens straight off onboarding, speak to what the user just
  // told us and the number they just watched the app work out — a cold generic
  // pitch wastes the one moment they're most invested.
  const [onbCtx, setOnbCtx] = useState(null);
  useEffect(() => {
    if (source !== 'onboarding') return;
    let active = true;
    AsyncStorage.multiGet(['pref_intent', 'pref_onboarding_s2s'])
      .then((pairs) => {
        if (!active) return;
        const map = Object.fromEntries(pairs);
        let s2s = null;
        try { s2s = map.pref_onboarding_s2s ? JSON.parse(map.pref_onboarding_s2s) : null; } catch { /* ignore */ }
        setOnbCtx({ intent: map.pref_intent || null, s2s });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [source]);

  const copy = useMemo(() => {
    if (source !== 'onboarding' || !onbCtx) return baseCopy;
    const goal = INTENT_PITCH[String(onbCtx.intent || '').split(',')[0]];
    const amt = onbCtx.s2s?.amount;
    const hasAmt = typeof amt === 'number' && amt > 0;
    const shown = hasAmt ? money(amt, { currency: onbCtx.s2s.currency || 'USD', cents: false }) : null;
    return {
      title: goal || baseCopy.title,
      sub: hasAmt
        ? `You have ${shown} safe to spend. Add what you spend and that number stays right.`
        : baseCopy.sub,
    };
  }, [source, onbCtx, baseCopy]);

  const annualStr = prices?.annual || '$89.99';
  const monthlyStr = prices?.monthly || '$9.99';

  // Compute the REAL savings % and per-month equivalent from the store's own
  // regional prices — a hardcoded "Save 25%" can be flat wrong in some markets.
  const math = useMemo(() => {
    const a = parsePrice(annualStr);
    const m = parsePrice(monthlyStr);
    if (!a || !m || m.value <= 0) return { perMonth: null, savePct: null, monthlyYear: null };
    const perMonth = formatLikePrice(a.value / 12, a);
    const savePct = Math.round((1 - a.value / (m.value * 12)) * 100);
    const monthlyYear = formatLikePrice(m.value * 12, m);
    return { perMonth, savePct: savePct > 0 && savePct < 90 ? savePct : null, monthlyYear };
  }, [annualStr, monthlyStr]);

  const selectPlan = (id) => { setPlan(id); track('plan_select', { plan: id, source }); };

  const handleSubscribe = async () => {
    track('checkout_start', { plan, source, trial: trialForSelected });
    setBusy(true);
    const res = await subscribe(plan);
    setBusy(false);
    if (res.ok) {
      track('purchase_success', { plan, source });
      haptics.success();
      setCelebrate((n) => n + 1);
    } else if (res.pending) {
      track('purchase_pending', { plan, source });
      Alert.alert('Payment on its way', 'Your payment is being confirmed. Your plan starts by itself as soon as it clears, usually within a few minutes.');
    } else if (res.cancelled) {
      track('purchase_cancel', { plan, source });
    } else {
      track('purchase_fail', { plan, source, error: res.error });
      Alert.alert('Nothing was bought', res.error || 'Please try again later.');
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    const res = await restore();
    setBusy(false);
    track('restore', { ok: !!res.ok });
    if (res.ok) Alert.alert('Your plan is back', 'Everything is open again.');
    else Alert.alert('Nothing to restore', res.error || `No previous purchases were found for this ${STORE_ACCOUNT}.`);
  };

  const handleCancel = () => {
    if (managedByStore && store !== STORE_NAME) {
      Alert.alert('Bought on another phone', `This plan is billed through ${store}. Change or cancel it there, on the phone you bought it with.`);
      return;
    }
    if (managedByStore) {
      Alert.alert(
        'Manage subscription',
        `Your subscription is billed through ${STORE_NAME}. We'll open your subscription settings where you can change or cancel it. Your plan stays active until the end of the period you paid for.`,
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Continue', onPress: () => cancel() },
        ],
      );
      return;
    }
    Alert.alert('Cancel subscription?', 'You keep Premium until the end of your current billing period.', [
      { text: 'Keep Premium', style: 'cancel' },
      {
        text: 'Cancel', style: 'destructive', onPress: async () => {
          setBusy(true);
          const res = await cancel();
          setBusy(false);
          Alert.alert(res.ok ? 'Subscription cancelled' : 'Could not cancel', res.ok ? 'Premium stays active until your period ends.' : (res.error || 'Try again later.'));
        },
      },
    ]);
  };

  // ── Success state ─────────────────────────────────────────────────────────
  if (justPurchased) {
    return (
      <View style={{ flex: 1 }}>
        <Confetti trigger={celebrate} />
        <View style={{ padding: 24, paddingTop: 48, alignItems: 'center', gap: 14 }}>
          <Mascot name="proud" height={150} win />
          <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), textAlign: 'center' }}>You’re all set</Text>
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', lineHeight: 22, maxWidth: 300 }}>{trialForSelected ? `Your ${TRIAL_DAYS} free days have started. Everything is open.` : 'Everything is open. Thank you for supporting SafeSpend.'}</Text>
          <View style={{ alignSelf: 'stretch', marginTop: 10 }}>
            <Button block size="lg" icon="check" onPress={() => (onClose ? onClose() : null)}>Continue</Button>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 16 }}>
      {/* Hero — mirrors the intent that opened the paywall */}
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), textAlign: 'center' }}>{owns ? 'SafeSpend Premium' : copy.title}</Text>
        {owns ? (
          <View style={{ marginTop: 10 }}>
            <Badge variant="primary" icon="check">{isTrialing ? 'Free trial active' : 'Active'}</Badge>
          </View>
        ) : (
          <Text style={{ fontFamily: ff.reg, fontSize: 15, color: c('fgMuted'), marginTop: 6, textAlign: 'center', lineHeight: 21, maxWidth: 320 }}>{copy.sub}</Text>
        )}
        {appTrial && appTrialEnds ? <Text style={{ fontFamily: ff.med, fontSize: 13, color: c('primary'), marginTop: 8, textAlign: 'center' }}>{`Everything is open until ${formatDate(appTrialEnds, 'long')}.`}</Text> : null}
      </View>

      {/* Value props — benefits, not a feature checklist */}
      {!owns ? (
        <View style={{ gap: 10, backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, padding: 14 }}>
          {VALUE_PROPS.map((v) => (
            <View key={v.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: c('primary', 0.13), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={v.icon} size={14} color={c('primary')} />
              </View>
              <Text style={{ flex: 1, fontFamily: ff.reg, fontSize: 13, color: c('fg'), lineHeight: 18 }}>{v.text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/*
        Apple requires the amount actually charged to be the clearest price in
        an auto-renewable subscription offer. The annual plan therefore leads
        with its yearly billed amount; its monthly equivalent is context only.
      */}
      {owns ? (
        // Their own plan, not two to choose from: a plan is changed where it is billed.
        <View style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, paddingHorizontal: 16, paddingVertical: 6 }}>
          <Facts items={[
            planType && { label: 'Your plan', value: PLAN_NAME[planType], text: true },
            currentPeriodEnd && { label: isTrialing ? 'Free until' : 'Renews on', value: formatDate(currentPeriodEnd, 'long'), text: true },
            { label: 'Billed through', value: store ? store.replace(/^the /, '') : 'Our website', text: true },
          ]} />
        </View>
      ) : (
      <View style={{ gap: 10 }}>
        {[
          {
            id: 'annual',
            name: 'Yearly',
            big: `${annualStr}/year`,
            small: math.perMonth ? `Equivalent to ${math.perMonth}/month` : null,
            badge: math.savePct ? `Save ${math.savePct}%` : 'Best value',
            chip: trialOnAnnual ? `${TRIAL_DAYS} days free` : null,
          },
          {
            id: 'monthly',
            name: 'Monthly',
            big: `${monthlyStr}/month`,
            small: math.monthlyYear ? `${math.monthlyYear} over a year` : null,
            badge: null,
            chip: trialOnAnnual ? 'No free trial' : null,
          },
        ].map((p) => {
          const active = plan === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => selectPlan(p.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${p.name} plan, ${p.big}${p.small ? `, ${p.small}` : ''}`}
              style={{ padding: 16, borderRadius: 14, borderWidth: 2, borderColor: active ? c('primary') : c('border'), backgroundColor: active ? c('primary', 0.06) : c('surface'), overflow: 'hidden' }}
            >
              {active ? <LinearGradient colors={[c('primary', 0.08), 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
              {p.badge ? (
                <View style={{ position: 'absolute', top: -1, right: 14, paddingVertical: 3, paddingHorizontal: 10, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, backgroundColor: c('primary') }}>
                  <Text style={{ fontSize: 11, fontFamily: ff.bold, color: c('onPrimary') }}>{p.badge}</Text>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{p.name}</Text>
                    {p.chip ? (
                      <Text style={{ fontSize: 11, fontFamily: ff.semi, color: p.id === 'annual' ? c('primary') : c('fgMuted') }}>{p.chip}</Text>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[num(700), { fontSize: 22, color: c('fg'), letterSpacing: -0.33, marginTop: 4 }]}>{p.big}</Text>
                  {p.small ? <Text style={{ fontFamily: ff.reg, fontSize: 13, color: c('fgMuted'), marginTop: 2 }}>{p.small}</Text> : null}
                </View>
                <View style={{ width: 22, height: 22, borderRadius: 9999, borderWidth: 2, borderColor: active ? c('primary') : c('fgMuted'), backgroundColor: active ? c('primary') : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {active ? <Icon name="check" size={12} color={c('onPrimary')} stroke={2.5} /> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      )}

      {/* Trial timeline — the anxiety killer */}
      {trialForSelected ? (
        <View style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, padding: 14 }}>
          <TimelineRow icon="lock" tone={c('primary')} day="Today" text="Everything opens. You pay nothing now." />
          <TimelineRow icon="bell" tone={c('warning')} day={`Day ${TRIAL_DAYS - 2}`} text={`${STORE_NAME_CAP} reminds you that the free days are ending. Cancel in your subscription settings if it is not for you.`} />
          <TimelineRow icon="check" tone={c('income')} day={`Day ${TRIAL_DAYS}`} text={`Your plan starts at ${annualStr} a year, unless you cancelled.`} last />
        </View>
      ) : null}

      {!owns ? <View>
        <Button block size="lg" onPress={handleSubscribe} disabled={busy || !storeReady}>
          {busy ? 'Opening the store…'
            : !storeReady ? 'Not available right now'
            : trialForSelected ? `Try ${TRIAL_DAYS} days free` : 'Subscribe'}
        </Button>
        <Text style={{ fontFamily: ff.reg, fontSize: 13, lineHeight: 18, color: c('fgMuted'), textAlign: 'center', marginTop: 8 }}>
            {!storeReady
              // Never advertise a price we can't actually charge — a Buy button
              // that only errors is an App Review rejection (3.1.1).
              ? `The store can’t be reached from this phone right now. Please try again later.`
              : trialForSelected
                ? `Nothing to pay today, then ${annualStr} a year. Cancel any time before.`
                : `${plan === 'annual' ? `${annualStr} a year` : `${monthlyStr} a month`}. Cancel any time.`}
          </Text>
      </View> : null}

      {!owns ? (
        storeReady ? (
          <View style={{ alignItems: 'center', marginTop: -6 }}>
            <LinkButton onPress={handleRestore} disabled={busy}>I already paid. Restore it</LinkButton>
          </View>
        ) : null
      ) : (
        <View style={{ alignItems: 'center', gap: 8, marginTop: -4 }}>
          <LinkButton onPress={handleCancel} disabled={busy}>{managedByStore ? 'Change or cancel' : 'Cancel my plan'}</LinkButton>
        </View>
      )}

      <View style={{ alignItems: 'center', paddingBottom: 12 }}>
        <Text style={{ fontFamily: ff.reg, fontSize: 13, color: c('fgMuted'), textAlign: 'center', lineHeight: 19 }}>{`${owns ? 'It renews by itself until you cancel.' : `Billed through ${STORE_NAME}. It renews by itself until you cancel in your subscription settings.`} Looking at your data and exporting it is always free.`}</Text>
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 4 }}>
          <LinkButton onPress={() => Linking.openURL(TERMS_URL)}>Terms</LinkButton>
          <LinkButton onPress={() => Linking.openURL(PRIVACY_URL)}>Privacy</LinkButton>
        </View>
      </View>
    </View>
  );
}
