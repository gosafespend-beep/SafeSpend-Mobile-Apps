import React, { useState } from 'react';
import { View, Text, Pressable, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { c, ff, glow, alpha } from '../theme/tokens';
import { Icon, Button } from './index';
import { useReducedMotion } from '../hooks/useReducedMotion';

const SLIDES = [
  { icon: 'wallet', title: 'What you can spend', body: 'Home starts with Safe to Spend: your money, less the bills and savings still to come this month. Tap it to see the sum.' },
  { icon: 'plus', title: 'Add things as they happen', body: 'Tap + when you spend or get paid. It takes a few seconds, and the number on Home follows.' },
  { icon: 'calendar', title: 'Bills and pay in one place', body: 'Upcoming, under More, holds everything that comes back: rent, salary, subscriptions. Tick a bill when you pay it.' },
  { icon: 'pieChart', title: 'Limits and reports', body: 'Set a monthly limit for the things you tend to overspend on. Reports show where the rest went.' },
];

export default function ProductTour({ open, onClose }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;

  const next = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (last) finish();
    else setI((n) => n + 1);
  };
  const finish = () => { setI(0); onClose && onClose(); };

  if (!open) return null;

  return (
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} statusBarTranslucent onRequestClose={finish}>
      <View style={{ flex: 1, backgroundColor: c('bg') }}>
        <LinearGradient colors={[alpha(c('primary'), 0.16), 'transparent']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.6 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '60%' }} />

        {/* Skip */}
        <View style={{ paddingTop: insets.top + 14, minHeight: insets.top + 58, paddingHorizontal: 20, alignItems: 'flex-end' }}>
          {!last ? (
            <Pressable onPress={finish} hitSlop={14} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontSize: 15, color: c('fgMuted'), fontFamily: ff.med }}>Skip</Text></Pressable>
          ) : null}
        </View>

        {/* Content */}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 22 }}>
          <View style={[{ width: 96, height: 96, borderRadius: 30, backgroundColor: c('primary'), alignItems: 'center', justifyContent: 'center' }, glow(c('primary'), 0.55)]}>
            <Icon name={slide.icon} size={44} color={c('onPrimary')} />
          </View>
          <Text style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), textAlign: 'center', letterSpacing: -0.3 }} accessibilityRole="header">{slide.title}</Text>
          <Text style={{ fontSize: 15, lineHeight: 23, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>{slide.body}</Text>
        </View>

        {/* Dots + action */}
        <View style={{ paddingHorizontal: 28, paddingBottom: insets.bottom + 44, gap: 22 }}>
          <View accessible accessibilityLabel={`${i + 1} of ${SLIDES.length}`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 7 }}>
            {SLIDES.map((_, idx) => (
              <View key={idx} style={{ width: idx === i ? 22 : 7, height: 7, borderRadius: 9999, backgroundColor: idx === i ? c('primary') : c('surfaceSecondary') }} />
            ))}
          </View>
          <Button block size="lg" icon={last ? 'check' : undefined} onPress={next}>
            {last ? 'Done' : 'Next'}
          </Button>
        </View>
      </View>
    </Modal>
  );
}
