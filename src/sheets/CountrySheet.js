import React, { useState, useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff } from '../theme/tokens';
import { FormSheet } from '../components/FormSheet';
import { Input, Icon } from '../components';
import { COUNTRIES, flagEmoji } from '../lib/countries';

/** Searchable country picker. `onSelect(code)` sets the region; `current` is the ISO-2 in use. */
export default function CountrySheet({ open, current, onSelect, onClose, bottomInset = 0 }) {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? COUNTRIES.filter((x) => x.name.toLowerCase().includes(s) || x.code.toLowerCase().includes(s)) : COUNTRIES;
  }, [q]);

  return (
    <FormSheet free open={open} onClose={onClose} title="Your country" bottomInset={bottomInset}>
      <Input leading="search" placeholder="Search countries" value={q} onChange={setQ} autoCorrect={false} />
      <View accessibilityRole="radiogroup">
        {filtered.map((ct) => {
          const active = current === ct.code;
          return (
            <Pressable key={ct.code} onPress={() => { onSelect(ct.code); onClose(); }} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={ct.name}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: active ? c('primary', 0.1) : 'transparent' }, pressed && { backgroundColor: c('surfaceHover') }]}>
              <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 22, fontFamily: ff.reg }}>{flagEmoji(ct.code)}</Text>
              <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{ct.name}</Text>
              {active ? <Icon name="check" size={18} color={c('primary')} stroke={2.6} /> : null}
            </Pressable>
          );
        })}
        {!filtered.length ? <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, textAlign: 'center', color: c('fgMuted'), paddingVertical: 20 }}>No match. Everything works without picking one.</Text> : null}
      </View>
    </FormSheet>
  );
}
