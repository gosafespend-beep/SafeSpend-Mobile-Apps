import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { c, ff, num, numText, alpha } from '../theme/tokens';
import { AnimatedNumber } from './motion';

/** The tinted card at the top of a screen that states one number. */
export function Hero({ tone, children, style }) {
  const t = tone || c('primary');
  return (
    <View style={[{ borderRadius: 14, borderWidth: 1, borderColor: alpha(t, 0.3), backgroundColor: c('surface'), padding: 18, overflow: 'hidden' }, style]}>
      <LinearGradient colors={[alpha(t, 0.12), alpha(t, 0.03), 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

/** Its label and amount. Shrinks to fit: a balance in shillings or rupiah is
 *  twice as long as one in dollars. */
export function HeroAmount({ label, value, format, color, note, size = 28, center, wait }) {
  const align = center ? 'center' : 'left';
  return (
    <View style={{ gap: 2, alignSelf: 'stretch' }}>
      {label ? <Text style={{ fontSize: 13, fontFamily: ff.med, color: c('fgMuted'), textAlign: align }}>{label}</Text> : null}
      <AnimatedNumber value={value} format={format} wait={wait} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1.3} style={[num(700), { fontSize: size, letterSpacing: -0.4, color: color || c('fg'), textAlign: align }]} />
      {note ? <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), textAlign: align }}>{note}</Text> : null}
    </View>
  );
}

/** Label on the left, value on the right. Used instead of three narrow tiles,
 *  which cut long amounts and could not grow with the text size. */
export function Facts({ items, style }) {
  const rows = items.filter(Boolean);
  // The label wraps before the amount does: half a number on each line reads as
  // two numbers. Text, and a pair of amounts, may still wrap between words.
  const whole = (x) => !x.text && !/\s\S*\s/.test(String(x.value).trim());
  return (
    <View style={style}>
      {rows.map((x, i) => (
        <View key={x.label} accessible accessibilityLabel={`${x.label}: ${x.value}`} style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingVertical: 9, borderTopWidth: i || x.line ? StyleSheet.hairlineWidth : 0, borderTopColor: c('border') }}>
          <Text style={{ flexShrink: 1, fontSize: 15, fontFamily: ff.reg, color: c('fgMuted') }}>{x.label}</Text>
          <Text style={[x.text ? { fontFamily: ff.med } : numText(x.value), { flexShrink: whole(x) ? 0 : 1, maxWidth: '75%', fontSize: 15, textAlign: 'right', color: x.color || c('fg') }]}>{x.value}</Text>
        </View>
      ))}
    </View>
  );
}
