import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, Pressable, ScrollView, Animated, Alert } from 'react-native';
import { KeyboardRoom, useKeyboardHeight, useClearOfKeyboard } from '../components/KeyboardRoom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, ff, num, alpha } from '../theme/tokens';
import { Button, Icon, Badge } from '../components';
import { AnimatedNumber, useAnimatedProgress, Reveal as Rise } from '../components/motion';
import { AmountField, SegmentField, ChipField, DateField, FieldHint } from '../components/FormSheet';
import { Input } from '../components';
import { DayOfMonth } from '../components/fields';
import OnboardingScene from '../components/OnboardingScene';
import CurrencyList from '../components/CurrencyList';
import { money, currencySymbol, SUPPORTED_CURRENCIES } from '../lib/format';
import { guessCurrency } from '../lib/locale';
import { parseAmount } from '../lib/amount';
import { toLocalISODate, formatDate } from '../lib/date';
import { computeAvailableToSpend } from '../lib/available';
import { buildSeed, previewInputs } from '../lib/onboardingSeed';
import { haptics } from '../lib/haptics';
import { isNetworkError } from '../lib/query';
import { track } from '../lib/analytics';
import { useBackButton } from '../hooks/useBackButton';
import { useAuth } from '../contexts/AuthContext';
import {
  stepsFor, ACCOUNT_OPTIONS, FREQUENCY_OPTIONS, CHAPTERS, BILL_SUGGESTIONS, FIRST_EXPENSE_SUGGESTIONS,
} from '../lib/onboardingSteps';

const DAY = 86400000;
const plusDays = (n) => toLocalISODate(new Date(Date.now() + n * DAY));

/** The next time a day of the month comes round after today. */
function nextDueOn(day, now = new Date()) {
  const at = (offset) => toLocalISODate(new Date(now.getFullYear(), now.getMonth() + offset, Math.min(day, new Date(now.getFullYear(), now.getMonth() + offset + 1, 0).getDate())));
  return at(0) > toLocalISODate(now) ? at(0) : at(1);
}

/** Likely next pay dates, so most people tap once instead of using a calendar. */
function payDateChoices(frequency) {
  if (frequency !== 'monthly') {
    return Array.from({ length: 7 }, (_, i) => plusDays(i + 1)).map((iso, i) => ({
      value: iso, label: i === 0 ? 'Tomorrow' : formatDate(iso, 'long').split(',')[0] + ' ' + formatDate(iso),
    }));
  }
  const now = new Date();
  const at = (day) => {
    const make = (offset) => {
      const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0).getDate();
      return new Date(now.getFullYear(), now.getMonth() + offset, Math.min(day, last));
    };
    const first = make(0);
    return toLocalISODate(toLocalISODate(first) > toLocalISODate(now) ? first : make(1)); // never today: see nextPayDate
  };
  return [1, 15, 25, 31].map((d) => ({ value: at(d), label: formatDate(at(d)) }))
    .filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i)
    .sort((a, b) => (a.value < b.value ? -1 : 1));
}

/**
 * Onboarding: six screens (lib/onboardingSteps.js), ending with a first logged
 * expense. `onComplete(seed, currency)` saves everything and resolves to
 * { ok, error }; this screen stays up, with the answers intact, until it works.
 */
export default function OnboardingScreen({ onComplete, topInset = 0, initialCurrency, intents = [], fromWelcome = false }) {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const typing = useKeyboardHeight() > 0;
  const clear = useClearOfKeyboard();
  const [index, setIndex] = useState(0);
  const [currency, setCurrency] = useState(() => initialCurrency || guessCurrency(SUPPORTED_CURRENCIES.map((x) => x.code)));
  const [accountType, setAccountType] = useState('bank');
  const [balance, setBalance] = useState('');
  const [payFrequency, setPayFrequency] = useState('monthly');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(null);
  const [otherDate, setOtherDate] = useState(false);
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDay, setBillDay] = useState(1);
  const [firstAmount, setFirstAmount] = useState('');
  const [firstWhat, setFirstWhat] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [refused, setRefused] = useState(false); // the server said no, rather than no connection

  const goBack = () => {
    if (saving) return;
    if (index > 0) { setIndex(index - 1); return; }
    Alert.alert('Use another account?', 'You’ll go back to the sign-in screen. You can finish setting up whenever you return.', [
      { text: 'Stay here', style: 'cancel' },
      { text: 'Sign out', onPress: signOut },
    ]);
  };
  useBackButton(() => { goBack(); return true; });

  const steps = useMemo(() => stepsFor(fromWelcome), [fromWelcome]);
  const step = steps[index];
  const isLast = index === steps.length - 1;
  const symbol = currencySymbol(currency);
  const m = (n) => money(n, { currency, cents: false, reveal: true });

  const payChoices = useMemo(() => payDateChoices(payFrequency), [payFrequency]);
  const answers = {
    accountType,
    balance: parseAmount(balance),
    payAmount: parseAmount(payAmount),
    payFrequency,
    payDate: payDate || payChoices[0].value,
    billName, billAmount: parseAmount(billAmount), billDay,
    firstAmount: parseAmount(firstAmount), firstWhat,
  };

  // The same rows that will be saved, through the same maths Home uses, so the
  // number here is the number on the next screen.
  const reveal = computeAvailableToSpend(previewInputs(buildSeed({ userId: null, currency, answers: { ...answers, firstAmount: 0 } })));
  const hasNumber = reveal.status !== 'new';
  // Say what happened to a bill that falls after this month, or it looks forgotten.
  const laterBill = answers.billAmount > 0 && !reveal.lines.some((l) => l.key === 'bills' && l.amount !== 0)
    ? `${billName.trim() || 'Your bill'}, ${m(answers.billAmount)}, is next due ${formatDate(nextDueOn(billDay))}. We start holding it back that month.` : null;

  const progressAnim = useAnimatedProgress(((index + 1) / steps.length) * 100);

  /* ---------------------------------------------------------- telemetry -- */
  useEffect(() => {
    track('onboarding_step', { step: step.id, index });
    // A light tap when the figure arrives. Deliberately impact(), not success():
    // success is for something achieved, and a shortfall must not feel like one.
    if (step.id === 'reveal') haptics.impact();
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const finished = useRef(false);
  const stepRef = useRef(step.id);
  stepRef.current = step.id;
  useEffect(() => () => {
    // Read from a ref with empty deps, or one walk-away is reported many times.
    if (!finished.current) track('onboarding_abandon', { step: stepRef.current });
  }, []);

  /* ------------------------------------------------------------- finish -- */
  const finish = async (skippedAt, withoutSaving = false) => {
    setSaving(true);
    setError(null);
    // `finished` first: a successful save unmounts this screen.
    finished.current = true;
    // With the first expense counted, unlike the number shown on the last step.
    const monthStatus = computeAvailableToSpend(previewInputs(buildSeed({ userId: null, currency, answers }))).status;
    const res = await onComplete(answers, currency, { withoutSaving, monthStatus });
    if (!res || res.ok) {
      if (skippedAt) track('onboarding_skip', { step: skippedAt });
      track('onboarding_complete', {
        currency, intents: intents.join(','), accountType,
        hasBalance: answers.balance > 0, hasIncome: answers.payAmount > 0, hasBill: answers.billAmount > 0,
        firstExpense: answers.firstAmount > 0, skipped: !!skippedAt, screens: steps.length,
      });
      return;
    }
    finished.current = false;
    setSaving(false);
    haptics.error();
    const offline = isNetworkError(res.error);
    setRefused(!offline);
    setError(offline
      ? 'No connection, so nothing is saved yet. Your answers are still here.'
      : 'Something went wrong while saving. Your answers are still here.');
  };

  const next = () => { if (isLast) finish(); else { setError(null); setIndex((i) => i + 1); } };
  // Skip leaves with whatever has been answered so far.
  const skip = () => finish(step.id);

  /* --------------------------------------------------------------- body -- */
  const account = ACCOUNT_OPTIONS.find((o) => o.id === accountType);
  const freq = FREQUENCY_OPTIONS.find((o) => o.id === payFrequency);

  const body = () => {
    switch (step.id) {
      case 'currency':
        return <CurrencyList value={currency} onChange={setCurrency} />;

      case 'account':
        return (
          <View style={{ gap: 18 }}>
            <ChipField label="Account" value={accountType} onChange={setAccountType}
              options={ACCOUNT_OPTIONS.map((o) => ({ value: o.id, label: o.label, icon: o.icon }))} />
            <AmountField label={account.balanceLabel} symbol={symbol} value={balance} onChange={setBalance}
              hint={accountType === 'credit' ? 'Money owed comes out of your Safe to Spend.' : 'We never ask for a bank login. You type it, you control it.'} />
          </View>
        );

      case 'pay':
        return (
          <View style={{ gap: 18 }}>
            <SegmentField label="How often" value={payFrequency}
              onChange={(v) => { setPayFrequency(v); setPayDate(null); setOtherDate(false); }}
              options={FREQUENCY_OPTIONS.map((o) => ({ value: o.id, label: o.label }))} />
            <AmountField label={freq.amountLabel} symbol={symbol} value={payAmount} onChange={setPayAmount} />
            {answers.payAmount > 0 ? (
              otherDate ? (
                <DateField label="Next payday" value={answers.payDate} minimumDate={new Date(Date.now() + DAY)} onChange={setPayDate} />
              ) : (
                <ChipField label="Next payday" value={answers.payDate}
                  onChange={(v) => { if (v === 'other') setOtherDate(true); else setPayDate(v); }}
                  options={[...payChoices, { value: 'other', label: 'Another date', icon: 'calendar' }]}
                  hint="Already been paid today? Choose the next one." />
              )
            ) : null}
          </View>
        );

      case 'bill':
        return (
          <View style={{ gap: 18 }}>
            <ChipField label="What is it?" value={BILL_SUGGESTIONS.includes(billName) ? billName : null} onChange={setBillName}
              options={BILL_SUGGESTIONS.map((s) => ({ value: s, label: s }))} />
            <Input placeholder="Or type a name" value={billName} onChange={setBillName} />
            <AmountField label="How much each month" symbol={symbol} value={billAmount} onChange={setBillAmount} />
            {answers.billAmount > 0 ? <DayOfMonth value={billDay} onChange={setBillDay} /> : null}
          </View>
        );

      case 'reveal':
        return hasNumber ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            {/* Counts up rather than appearing. A number that lands instantly
                reads as a receipt. */}
            <AnimatedNumber
              value={reveal.availableToSpend}
              format={m}
              numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
              maxFontSizeMultiplier={1.3}
              style={[num(700), { fontSize: 40, letterSpacing: -0.6, color: reveal.status === 'danger' ? c('expense') : c('primary') }]}
            />
            <View style={{ flexDirection: 'row' }}><Badge variant={reveal.status === 'danger' ? 'expense' : reveal.status === 'caution' ? 'warning' : 'income'}>
              {reveal.status === 'danger' ? 'Short this month' : reveal.status === 'caution' ? 'Tight' : 'Comfortable'}
            </Badge></View>
            <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>
              {reveal.availableToSpend > 0
                ? `About ${m(reveal.dailySafe)} a day for the ${reveal.daysRemaining} days left this month.`
                : `${reveal.statusMessage}. Knowing now gives you time to adjust.`}
            </Text>
            <View style={{ alignSelf: 'stretch', gap: 10, backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, padding: 16, marginTop: 4 }}>
              {reveal.lines.filter((l) => l.amount !== 0 || l.key === 'liquid').map((l) => (
                <View key={l.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={{ flex: 1, fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{l.label}</Text>
                  <Text style={[num(600), { fontSize: 13, color: c('fg') }]}>{l.key === 'liquid' ? m(l.amount) : `${l.sign > 0 ? '+' : '−'}${m(l.amount)}`}</Text>
                </View>
              ))}
            </View>
            {laterBill ? <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>{laterBill}</Text> : null}
          </View>
        ) : (
          <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>
            This is where your number will be: what you can spend after bills are covered. Go back to add a balance or your pay, or do it later from Home.
          </Text>
        );

      case 'first-expense':
        return (
          <View style={{ gap: 18 }}>
            <AmountField label="How much" symbol={symbol} value={firstAmount} onChange={setFirstAmount} />
            <ChipField label="What was it?" value={FIRST_EXPENSE_SUGGESTIONS.includes(firstWhat) ? firstWhat : null} onChange={setFirstWhat}
              options={FIRST_EXPENSE_SUGGESTIONS.map((s) => ({ value: s, label: s }))} />
            <Input placeholder="Or type what it was" value={firstWhat} onChange={setFirstWhat} />
            <FieldHint>This is already out of the balance you gave us, so your number stays the same.</FieldHint>
          </View>
        );

      default:
        return null;
    }
  };

  // Optional screens say so on the button instead of blocking.
  const empty = (step.id === 'pay' && !answers.payAmount) || (step.id === 'bill' && !answers.billAmount) || (step.id === 'account' && !answers.balance);
  const nextLabel = saving ? 'Saving…'
    : isLast ? (answers.firstAmount > 0 ? 'Save and open SafeSpend' : 'Open SafeSpend')
      : empty ? (step.id === 'account' ? 'I’ll add it later' : step.id === 'pay' ? 'No regular pay' : 'Nothing right now')
        : 'Continue';

  // A shortfall gets the steady picture, never the celebrating one.
  const sceneVariant = reveal.status === 'danger' ? 'steady' : reveal.status === 'caution' ? 'caution' : 'safe';

  return (
    <KeyboardRoom bottom={insets.bottom + 12} style={{ backgroundColor: c('bg'), paddingTop: topInset + 8 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={goBack} disabled={saving} hitSlop={8} accessibilityRole="button" accessibilityLabel={index > 0 ? 'Back' : 'Use another account'} style={{ width: 36, height: 44, marginLeft: -8, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chevronLeft" size={22} color={c('fg')} />
          </Pressable>
          <View
            accessible accessibilityRole="progressbar"
            accessibilityLabel={`Step ${index + 1} of ${steps.length}, ${CHAPTERS[step.chapter]}`}
            style={{ flex: 1, height: 4, borderRadius: 9999, backgroundColor: c('surfaceMuted'), overflow: 'hidden' }}
          >
            <Animated.View style={{ width: progressAnim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: 9999, backgroundColor: c('primary') }} />
          </View>
          <Pressable onPress={skip} disabled={saving} accessibilityRole="button" accessibilityLabel="Skip the rest" accessibilityHint="Keeps what you have entered" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: c('fgMuted'), fontSize: 13, fontFamily: ff.med }}>Skip</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView {...clear} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20, paddingHorizontal: 20 }}>
        <Rise key={step.id} y={8}>
          <View style={{ marginTop: 4, marginBottom: 14 }}>
            <OnboardingScene stepId={step.id} variant={sceneVariant} height={128} />
          </View>
          <View style={{ marginBottom: 18 }}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ fontSize: 22, fontFamily: ff.bold, letterSpacing: -0.4, color: c('fg'), textAlign: step.id === 'reveal' ? 'center' : 'left' }}>
              {step.title}
            </Text>
            {step.subtitle ? (
              <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 6, lineHeight: 21 }}>{step.subtitle}</Text>
            ) : null}
          </View>
          {body()}
        </Rise>
      </ScrollView>

      <View style={{ paddingTop: 12, paddingBottom: typing ? 12 : 0, paddingHorizontal: 20, gap: 8, borderTopWidth: 1, borderTopColor: alpha(c('border'), 0.6) }}>
        {error ? <FieldHint error>{error}</FieldHint> : null}
        <Button block size="lg" variant={empty ? 'outline' : 'primary'} onPress={next} disabled={saving}>{error ? 'Try again' : nextLabel}</Button>
        {error && refused ? <Button block variant="ghost" onPress={() => finish(step.id, true)} disabled={saving}>Open SafeSpend without this</Button> : null}
      </View>
    </KeyboardRoom>
  );
}
