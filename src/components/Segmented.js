import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff, shadow, CLEAR } from '../theme/tokens';

/** Two or three views of the same screen. options = [[value, label], ...] */
export function Segmented({ options, value, onChange, style }) {
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: 'row', gap: 4, padding: 4, backgroundColor: c('surfaceSecondary'), borderRadius: 12 }, style]}>
      {options.map(([id, label]) => {
        const active = value === id;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={[{ flex: 1, minHeight: 44, paddingHorizontal: 6, borderRadius: 9, backgroundColor: CLEAR, alignItems: 'center', justifyContent: 'center' }, active && { backgroundColor: c('surface'), ...shadow(1) }]}>
            <Text style={{ fontSize: 15, fontFamily: active ? ff.semi : ff.med, color: active ? c('fg') : c('fgMuted'), textAlign: 'center' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
