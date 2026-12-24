import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, Animated } from 'react-native';
import { KeyboardRoom } from '../components/KeyboardRoom';
import Mascot from '../components/Mascot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { c, ff, num, hsl } from '../theme/tokens';
import { Button, Icon, LinkButton } from '../components';
import CurrencyList from '../components/CurrencyList';
import { useAnimatedProgress } from '../components/motion';
import { SUPPORTED_CURRENCIES } from '../lib/format';
import { guessCurrency } from '../lib/locale';
import { currencyForCountry } from '../lib/regions';
import { useRegion } from '../contexts/RegionContext';
import { track } from '../lib/analytics';
import { useBackButton } from '../hooks/useBackButton';


// Persisted so the app never shows this pre-auth flow twice, and so the
// answers can prefill the post-sign-up setup.
export const WELCOME_SEEN_KEY = 'pref_welcome_seen';
export const INTENT_KEY = 'pref_intent';
export const PRE_CURRENCY_KEY = 'pref_pre_currency';

const STEPS = ['Intro', 'Goal', 'Currency'];

const INTENTS = [
  { key: 'overspend', icon: 'shield', tone: '158 64% 45%', title: 'Stop overspending', body: 'See what is left before you spend it.' },
  { key: 'save', icon: 'piggy', tone: '262 52% 56%', title: 'Save for a goal', body: 'Put money aside for something you want.' },
  { key: 'debt', icon: 'scale', tone: '350 70% 55%', title: 'Pay off debt', body: 'See what you owe and when it ends.' },
  { key: 'track', icon: 'barChart', tone: '200 70% 50%', title: 'See where it goes', body: 'Keep track of what comes in and goes out.' },
];

const VALUE_PROPS = [
  { icon: 'wallet', text: 'What you can spend, after bills and savings' },
  { icon: 'calendar', text: 'Every bill and payday before it arrives' },
  { icon: 'shield', text: 'No bank login. You add what you want to track.' },
];

/**
 * Pre-auth welcome. Shows the value, captures intent + currency, then hands off
 * to sign-up — so the user meets the product before hitting an auth wall.
 * `onDone(mode)` advances the root gate to AuthScreen ('signup' | 'signin').
 */
export default function WelcomeScreen({ onDone, topInset = 0 }) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  /*
   * Plural on purpose. People arrive with more than one reason -- paying off a
   * card AND trying to stop overspending is the normal case. Headspace found
   * that letting users pick several instead of forcing one lifted free trial
   * conversion by 10%, and forcing a single choice also throws away the second
   * answer, which the dashboard could have used.
   */
  const [intents, setIntents] = useState([]);
  const [currency, setCurrency] = useState(() => guessCurrency(SUPPORTED_CURRENCIES.map((x) => x.code)));
  // Region resolves asynchronously (and can come from a stored override, not just
  // the device locale), so re-derive the default once it lands — but never
  // overwrite a currency the user has already chosen themselves.
  const { country, loaded: regionLoaded } = useRegion();
  const currencyTouched = React.useRef(false);
  useEffect(() => {
    if (!regionLoaded || currencyTouched.current) return;
    const best = currencyForCountry(country, SUPPORTED_CURRENCIES.map((x) => x.code));
    if (best) setCurrency(best);
  }, [regionLoaded, country]);
  const chooseCurrency = (code) => { currencyTouched.current = true; setCurrency(code); };
  // Already guessed from the phone, so the usual case is one tap; the full list
  // opens only when the guess is wrong.
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const fill = useAnimatedProgress(((step + 1) / STEPS.length) * 100);

  useEffect(() => { track('welcome_start'); }, []);

  // Step events fire on ENTER (including the very first step) so per-step drop-off
  // is measurable. Firing on exit made "viewed and bailed" look identical to
  // "never got there".
  useEffect(() => { track('welcome_step', { step: STEPS[step], index: step }); }, [step]);

  const selected = SUPPORTED_CURRENCIES.find((x) => x.code === currency) || SUPPORTED_CURRENCIES[0];

  const finish = async (mode) => {
    try {
      await AsyncStorage.multiSet([
        [WELCOME_SEEN_KEY, 'true'],
        [PRE_CURRENCY_KEY, currency],
        // Comma-separated, matching web, so an older single-value key still reads.
        ...(intents.length ? [[INTENT_KEY, intents.join(',')]] : []),
      ]);
    } catch { /* best-effort; the gate still advances */ }
    track('welcome_complete', { intents: intents.join(','), count: intents.length, currency, mode });
    onDone && onDone(mode, { currency, intents });
  };

  const next = () => setStep((n) => Math.min(n + 1, STEPS.length - 1));
  const back = () => { if (pickingCurrency) setPickingCurrency(false); else setStep((n) => n - 1); };
  useBackButton(() => { if (step === 0 && !pickingCurrency) return false; back(); return true; });
  const toggle = (key) => setIntents((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const name = STEPS[step];

  const heading = (title, sub) => (
    <View style={{ marginBottom: 20 }}>
      <Text accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, fontFamily: ff.bold, letterSpacing: -0.4, color: c('fg') }}>{title}</Text>
      <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 8 }}>{sub}</Text>
    </View>
  );

  return (
    <KeyboardRoom bottom={insets.bottom + 16} style={{ backgroundColor: c('bg'), paddingTop: topInset + 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 20 }}>
        {step > 0 ? (
          <Pressable onPress={back} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c('surfaceSecondary') }}><Icon name="chevronLeft" size={20} color={c('fg')} /></Pressable>
        ) : null}
        <View accessibilityRole="progressbar" accessibilityLabel={`Step ${step + 1} of ${STEPS.length}`} style={{ flex: 1, height: 4, backgroundColor: c('surfaceSecondary'), borderRadius: 9999, overflow: 'hidden' }}>
          <Animated.View style={{ width: fill.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'], extrapolate: 'clamp' }), height: '100%', backgroundColor: c('primary') }} />
        </View>
      </View>

      <ScrollView key={name} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {name === 'Intro' ? (
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14, marginBottom: 22 }}>
              <Mascot name="hello" height={136} facing="right" />
              <View style={{ flex: 1, padding: 14, borderRadius: 16, borderBottomLeftRadius: 4, backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border') }}>
                <Text style={{ fontSize: 17, lineHeight: 23, fontFamily: ff.semi, color: c('fg') }}>Hi, I’m Tally.</Text>
                <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>I look after your coins, and curl up tight around them when money is short.</Text>
              </View>
            </View>
            {heading('Know what you can spend', 'It starts with what you have, sets aside your bills and savings, and shows you the rest.')}
            <View style={{ gap: 16 }}>
              {VALUE_PROPS.map((v) => (
                <View key={v.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c('primary', 0.14), alignItems: 'center', justifyContent: 'center' }}><Icon name={v.icon} size={18} color={c('primary')} /></View>
                  <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, fontFamily: ff.med, color: c('fg') }}>{v.text}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {name === 'Goal' ? (
          <View>
            {heading('What would help you most?', 'Pick as many as you like. It decides what we show you first.')}
            <View style={{ gap: 10 }}>
              {INTENTS.map((it) => {
                const active = intents.includes(it.key);
                return (
                  <Pressable key={it.key} onPress={() => toggle(it.key)} accessibilityRole="checkbox" accessibilityState={{ checked: active }} accessibilityLabel={`${it.title}. ${it.body}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: active ? c('primary') : c('border'), backgroundColor: active ? c('primary', 0.08) : c('surface') }}>
                    <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: hsl(it.tone, 0.16), alignItems: 'center', justifyContent: 'center' }}><Icon name={it.icon} size={20} color={hsl(it.tone)} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{it.title}</Text>
                      <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{it.body}</Text>
                    </View>
                    {/* Square, because more than one can be ticked. */}
                    <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: active ? c('primary') : c('fgMuted'), backgroundColor: active ? c('primary') : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {active ? <Icon name="check" size={14} color={c('onPrimary')} stroke={3} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {name === 'Currency' ? (
          <View>
            {heading('Your currency', country && !pickingCurrency ? 'We guessed this from your phone.' : 'Pick the one you use most. You can change it later.')}
            {pickingCurrency ? <CurrencyList value={currency} onChange={(code) => { chooseCurrency(code); setPickingCurrency(false); }} /> : (
              <Pressable onPress={() => setPickingCurrency(true)} accessibilityRole="button" accessibilityLabel={`${selected.name}. Change it`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 14, borderWidth: 1.5, borderColor: c('primary'), backgroundColor: c('primary', 0.08) }, pressed && { opacity: 0.8 }]}>
                <Text maxFontSizeMultiplier={1.2} style={[num(700), { fontSize: 28, minWidth: 46, textAlign: 'center', color: c('fg') }]}>{selected.symbol}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{selected.name}</Text>
                  <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{`${selected.country} · ${selected.code}`}</Text>
                </View>
                <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('primary') }}>Change</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 8 }}>
        {name === 'Currency' ? <Button block size="lg" onPress={() => finish('signup')}>Create an account</Button>
          : <Button block size="lg" onPress={next}>{name === 'Goal' && !intents.length ? 'Skip' : 'Continue'}</Button>}
        {/* On every step: someone coming back should not sit through the questions. */}
        <View style={{ alignItems: 'center' }}><LinkButton onPress={() => finish('signin')}>I already have an account</LinkButton></View>
      </View>
    </KeyboardRoom>
  );
}
