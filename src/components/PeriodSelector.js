import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff } from '../theme/tokens';
import { PeriodPill } from './index';
import { usePeriod } from '../contexts/PeriodContext';

const MODES = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All time' },
];

/** Which stretch of time a screen shows. Shared by Activity, Budget and Reports. */
export function PeriodSelector({ style }) {
  const { mode, setMode, label, prev, next, canGoNext, goToNow } = usePeriod();
  return (
    <View style={[{ gap: 8 }, style]}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, backgroundColor: c('surfaceSecondary'), borderRadius: 11 }}>
        {MODES.map((m) => {
          const active = mode === m.value;
          return (
            <Pressable key={m.value} onPress={() => setMode(m.value)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={{ flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: active ? c('surface') : 'transparent' }}>
              <Text maxFontSizeMultiplier={1.4} style={{ fontSize: 13, fontFamily: active ? ff.semi : ff.med, color: active ? c('fg') : c('fgMuted') }}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {mode === 'all' ? null : (
        <PeriodPill value={label} onPrev={prev} onNext={canGoNext ? next : null} onReset={canGoNext ? goToNow : null} resetLabel={mode === 'month' ? 'This month' : 'This year'} />
      )}
    </View>
  );
}
