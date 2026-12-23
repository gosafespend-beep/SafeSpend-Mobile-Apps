import React, { useRef, useEffect, useState } from 'react';
import { View, Text, Pressable, Animated, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle, Line as SvgLine } from 'react-native-svg';
import { c, ff, num, motion } from '../theme/tokens';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useAnimatedProgress } from './motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const TIP_W = 124;

/** Width inside a card: the screen less its padding and the card's. Read on
 *  every render, so turning a tablet or a folding phone redraws the chart. */
const useChartWidth = () => Math.max(200, useWindowDimensions().width - 28 - 32);

function niceMax(v) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) * pow;
}

// 0→1 once per `dep`; already 1 when the phone asks for less motion. SVG props
// can't use the native driver.
function useChartReveal(dep) {
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { anim.setValue(1); return undefined; }
    anim.setValue(0);
    const a = Animated.timing(anim, { toValue: 1, duration: motion.duration.slow, easing: motion.easing.decelerate, useNativeDriver: false });
    a.start();
    return () => a.stop && a.stop();
  }, [dep, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return anim;
}

/** What each colour stands for. Required whenever a chart has two of them. */
export function Legend({ items }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 10 }}>
      {items.map((x) => (
        <View key={x.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: x.color }} />
          <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{x.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Names under the plot. Twelve months do not fit, so every other one goes. */
function AxisLabels({ labels, active, spread }) {
  const step = labels.length > 7 ? 2 : 1;
  return (
    <View style={{ flexDirection: 'row', justifyContent: spread ? 'space-between' : 'flex-start', marginTop: 6 }}>
      {labels.map((l, i) => (
        <Text key={i} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ width: spread ? undefined : `${100 / labels.length}%`, textAlign: 'center', fontSize: 11, fontFamily: active === i ? ff.semi : ff.reg, color: active === i ? c('fg') : c('fgMuted') }}>
          {active === i || (labels.length - 1 - i) % step === 0 ? l : ' '}
        </Text>
      ))}
    </View>
  );
}

function Tip({ x, width, title, rows }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: Math.max(0, Math.min(width - TIP_W, x - TIP_W / 2)), width: TIP_W, backgroundColor: c('surfaceElevated'), borderWidth: 1, borderColor: c('border'), borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10 }}>
      <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 11, fontFamily: ff.reg, color: c('fgMuted') }}>{title}</Text>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {rows.length > 1 ? <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: r.color }} /> : null}
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[num(600), { flexShrink: 1, fontSize: 13, color: c('fg') }]}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

const summary = (data, say) => data.map((d) => `${d.label} ${say(d)}`).join(', ');

/** Two bars a month. data = [{ label, ...}], series = [{ key, label, color }] */
export function GroupedBars({ data = [], series, height = 160, format }) {
  const w = useChartWidth();
  const [active, setActive] = useState(null);
  const grow = useChartReveal(data.map((d) => series.map((s) => d[s.key]).join()).join());
  const max = niceMax(Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key] || 0))));
  const groupW = w / Math.max(1, data.length);
  const barW = Math.min(14, Math.max(4, (groupW - 8) / series.length));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary(data, (d) => series.map((s) => `${s.label} ${format(d[s.key] || 0)}`).join(' and '))}>
      <Legend items={series} />
      <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 11, fontFamily: ff.reg, color: c('fgMuted'), marginBottom: 2 }}>{format(max)}</Text>
      <View style={{ height, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c('border'), flexDirection: 'row' }}>
        {data.map((d, i) => (
          <Pressable key={i} accessible={false} onPress={() => setActive(active === i ? null : i)} style={{ width: groupW, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, backgroundColor: active === i ? c('surfaceSecondary') : 'transparent' }}>
            {series.map((s) => {
              const v = d[s.key] || 0;
              return <Animated.View key={s.key} style={{ width: barW, height: grow.interpolate({ inputRange: [0, 1], outputRange: [0, v > 0 ? Math.max(2, (v / max) * (height - 4)) : 0] }), borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: s.color }} />;
            })}
          </Pressable>
        ))}
        {active != null && data[active] ? <Tip x={active * groupW + groupW / 2} width={w} title={data[active].label} rows={series.map((s) => ({ value: format(data[active][s.key] || 0), color: s.color }))} /> : null}
      </View>
      <AxisLabels labels={data.map((d) => d.label)} active={active} />
    </View>
  );
}

/** One line. data = [{ label, value }]. Tap or drag to read a point. */
export function LineChart({ data = [], height = 150, color = c('primary'), format = (v) => String(Math.round(v)) }) {
  const w = useChartWidth();
  const [active, setActive] = useState(null);
  const vals = data.map((d) => Number(d.value) || 0);
  const top = Math.max(...vals, 0);
  const low = Math.min(...vals, 0);
  // Room for losses as well as gains; the zero line is drawn wherever it falls.
  const max = top > 0 ? niceMax(top) : 0;
  const min = low < 0 ? -niceMax(-low) : 0;
  const pad = 8;
  const y = (v) => pad + ((max - v) / ((max - min) || 1)) * (height - pad * 2);
  const inset = 6;
  const stepX = data.length > 1 ? (w - inset * 2) / (data.length - 1) : 0;
  const pts = vals.map((v, i) => ({ x: inset + i * stepX, y: y(v), v }));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  let len = 1;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const reveal = useChartReveal(line);
  const last = pts[pts.length - 1];
  const at = active != null ? pts[active] : null;
  const pick = (e) => setActive(Math.max(0, Math.min(pts.length - 1, stepX ? Math.round((e.nativeEvent.locationX - inset) / stepX) : 0)));
  if (!last) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary(data, (d) => format(Number(d.value) || 0))}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`Highest ${format(Math.max(...vals))}`}</Text>
        <Text style={[num(600), { fontSize: 13, color: c('fg') }]}>{`${data[data.length - 1].label} ${format(last.v)}`}</Text>
      </View>
      <View onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick} onResponderTerminationRequest={() => true}>
        <Svg width={w} height={height} pointerEvents="none">
          <SvgLine x1={0} y1={y(max)} x2={w} y2={y(max)} stroke={c('border')} strokeWidth={1} />
          <SvgLine x1={0} y1={y(0)} x2={w} y2={y(0)} stroke={low < 0 ? c('fgMuted') : c('border')} strokeWidth={1} />
          {pts.length > 1 ? <Path d={`${line} L${last.x},${y(0)} L${pts[0].x},${y(0)} Z`} fill={color} opacity={0.1} /> : null}
          <AnimatedPath d={line} stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={reveal.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })} />
          {at ? <SvgLine x1={at.x} y1={0} x2={at.x} y2={height} stroke={c('fgMuted')} strokeWidth={1} /> : null}
          <Circle cx={(at || last).x} cy={(at || last).y} r={5} fill={color} stroke={c('surface')} strokeWidth={2} />
        </Svg>
        {at ? <Tip x={at.x} width={w} title={data[active].label} rows={[{ value: format(at.v) }]} /> : null}
      </View>
      <AxisLabels spread labels={data.map((d) => d.label)} active={active} />
    </View>
  );
}

/** One whole in named parts. parts = [{ label, value, color }] */
export function SplitBar({ parts, height = 14 }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <View style={{ flexDirection: 'row', height, gap: 2, borderRadius: 9999, overflow: 'hidden', backgroundColor: shown.length ? 'transparent' : c('surfaceSecondary') }}>
      {shown.map((p) => <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />)}
    </View>
  );
}

/** Said instead of drawing an empty chart. */
export function ChartGhost({ message = 'Not enough to show yet.' }) {
  return <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), paddingVertical: 10 }}>{message}</Text>;
}

function HBarRow({ d, max, format, onPress }) {
  const anim = useAnimatedProgress(d.value > 0 ? Math.max(2, (d.value / max) * 100) : 0);
  const width = anim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'], extrapolate: 'clamp' });
  const body = (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.reg, color: c('fg') }} numberOfLines={1}>{d.label}</Text>
        <Text style={[num(600), { fontSize: 15, color: c('fg') }]}>{format(d.value)}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c('surfaceSecondary'), overflow: 'hidden' }}>
        <Animated.View style={{ width, height: '100%', borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: d.color || c('primary') }} />
      </View>
    </>
  );
  const label = `${d.label}, ${format(d.value)}`;
  return onPress
    ? <Pressable onPress={() => onPress(d)} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Shows what is in it" style={({ pressed }) => [{ gap: 6, minHeight: 44, justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>{body}</Pressable>
    : <View accessible accessibilityLabel={label} style={{ gap: 6 }}>{body}</View>;
}

/** Ranked bars. data = [{ label, value, color }]; onPress(item) is optional. */
export function HBars({ data = [], format = (v) => String(v), onPress }) {
  const max = Math.max(1, ...data.map((d) => d.value || 0));
  return <View style={{ gap: 12 }}>{data.map((d, i) => <HBarRow key={`${d.label}-${i}`} d={d} max={max} format={format} onPress={onPress} />)}</View>;
}
