import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff, num } from '../theme/tokens';
import { Icon, Input } from './index';
import { SUPPORTED_CURRENCIES } from '../lib/format';
import { guessCurrency } from '../lib/locale';

/** Every supported currency, the device's own first, with search. */
export default function CurrencyList({ value, onChange }) {
  const [search, setSearch] = useState('');
  const list = useMemo(() => {
    const local = guessCurrency(SUPPORTED_CURRENCIES.map((x) => x.code));
    const first = SUPPORTED_CURRENCIES.filter((x) => x.code === local);
    const all = [...first, ...SUPPORTED_CURRENCIES.filter((x) => x.code !== local)];
    const q = search.trim().toLowerCase();
    return q ? all.filter((x) => `${x.name} ${x.code} ${x.country}`.toLowerCase().includes(q)) : all;
  }, [search]);
  return (
    <View style={{ gap: 10 }}>
      <Input leading="search" placeholder="Search currencies" value={search} onChange={setSearch} autoCapitalize="none" autoCorrect={false} />
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {list.map((cur) => {
          const active = value === cur.code;
          return (
            <Pressable key={cur.code} onPress={() => onChange(cur.code)} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={`${cur.name}, ${cur.country}`}
              style={{ minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: active ? c('primary') : c('border'), backgroundColor: active ? c('primary', 0.1) : c('surface'), flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text maxFontSizeMultiplier={1.2} style={[num(600), { fontSize: 17, minWidth: 40, textAlign: 'center', color: c('fg') }]}>{cur.symbol}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{cur.name}</Text>
                <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`${cur.country} · ${cur.code}`}</Text>
              </View>
              {active ? <Icon name="check" size={18} color={c('primary')} stroke={2.6} /> : null}
            </Pressable>
          );
        })}
        {!list.length ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', paddingVertical: 20 }}>No match. Pick the closest one; you can change it later.</Text> : null}
      </View>
    </View>
  );
}
