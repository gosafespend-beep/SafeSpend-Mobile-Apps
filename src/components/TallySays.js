import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Icon } from './index';
import { Reveal } from './motion';
import Mascot from './Mascot';

/**
 * Tally beside a speech bubble. Tapping the bubble does what it offers; tapping
 * her brings the next thing she has to say. Nothing changes by itself while
 * someone is reading.
 */
export function TallySays({ lines, mascot, onAct }) {
  const [at, setAt] = useState({ first: lines[0].key, i: 0 });
  // Something new and more pressing takes over from wherever she had got to.
  const i = at.first === lines[0].key ? at.i % lines.length : 0;
  const line = lines[i];
  const next = () => {
    if (lines.length < 2) return false;
    setAt({ first: lines[0].key, i: (i + 1) % lines.length });
    return true;
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 12 }}>
      <Pressable
        onPress={() => onAct(line)} accessibilityRole="button" accessibilityLabel={`Tally says: ${line.text}`} accessibilityHint={line.action}
        accessibilityActions={lines.length > 1 ? [{ name: 'next', label: 'Next message' }] : undefined} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'next') next(); }}
        style={({ pressed }) => ({ flex: 1, marginBottom: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c('border'), backgroundColor: c(pressed ? 'surfaceHover' : 'surfaceElevated') })}
      >
        <View style={{ position: 'absolute', right: -6, bottom: 34, width: 11, height: 11, backgroundColor: c('surfaceElevated'), borderTopWidth: 1, borderRightWidth: 1, borderColor: c('border'), transform: [{ rotate: '45deg' }] }} />
        <Reveal key={line.key} y={4}>
          <Text style={{ fontSize: 15, lineHeight: 21, minHeight: 63, fontFamily: ff.med, color: c('fg') }}>{line.text}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 }}>
            <Text style={{ flexShrink: 1, fontSize: 13, fontFamily: ff.semi, color: c('primary') }}>{line.action}</Text>
            <Icon name="chevronRight" size={14} color={c('primary')} />
            <View style={{ flex: 1 }} />
            {lines.length > 1 ? lines.map((l, n) => <View key={l.key} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c(n === i ? 'primary' : 'border') }} />) : null}
          </View>
        </Reveal>
      </Pressable>
      <Mascot name={mascot} height={100} watch says={line.key} onPoke={next} />
    </View>
  );
}
