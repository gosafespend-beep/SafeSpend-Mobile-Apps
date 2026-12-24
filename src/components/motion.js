import React, { useEffect, useRef, useState } from 'react';
import { Animated, Text } from 'react-native';
import { motion } from '../theme/tokens';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { mergeRows } from '../lib/flow';

/**
 * A number that rolls from its previous value to the new one. `format` turns the
 * interpolated float into the display string (e.g. money()). Snaps instantly when
 * reduce-motion is on. By default counts up from 0 on first mount. `wait` is a
 * function giving the milliseconds to hold the old number first.
 */
export function AnimatedNumber({ value = 0, format = (n) => String(Math.round(n)), duration = motion.duration.slow, animateOnMount = true, wait, style, ...rest }) {
  const reduced = useReducedMotion();
  const start = animateOnMount ? 0 : value;
  const anim = useRef(new Animated.Value(start)).current;
  const [display, setDisplay] = useState(() => format(start));

  // The rendered string depends on more than `value`: `format` closes over the
  // display currency and the "Hide amounts" flag. Keying the effect on `value`
  // alone meant a formatter change never re-ran it, so the cached string stayed —
  // turning on Hide amounts left the Safe-to-Spend hero and stat cards showing
  // real balances while everything else masked. Comparing the formatted OUTPUT
  // (a string, compared by value) re-syncs on those changes without re-running
  // on every render.
  const formatted = format(value);

  useEffect(() => {
    if (reduced) { anim.setValue(value); setDisplay(formatted); return undefined; }
    const id = anim.addListener(({ value: v }) => setDisplay(format(v)));
    const sub = Animated.timing(anim, { toValue: value, duration, delay: wait ? wait() : 0, easing: motion.easing.decelerate, useNativeDriver: false });
    sub.start();
    return () => { anim.removeListener(id); sub.stop && sub.stop(); };
  }, [value, reduced, formatted]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Text style={style} {...rest}>{display}</Text>;
}

/**
 * Drives a 0→value fill (progress bars, rings, donuts). Returns an Animated.Value
 * the caller interpolates. Snaps under reduce-motion.
 */
export function useAnimatedProgress(value, { duration = motion.duration.slow, animateOnMount = true } = {}) {
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(animateOnMount ? 0 : value)).current;
  useEffect(() => {
    if (reduced) { anim.setValue(value); return undefined; }
    const a = Animated.timing(anim, { toValue: value, duration, easing: motion.easing.decelerate, useNativeDriver: false });
    a.start();
    return () => a.stop && a.stop();
  }, [value, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return anim;
}

/**
 * Mount reveal: fade + slide-up. Pass `delay` to stagger a list. Native-driven
 * (opacity + transform), so it stays on the UI thread.
 */
export function Reveal({ children, delay = 0, y = 8, duration = motion.duration.base, style }) {
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { anim.setValue(1); return undefined; }
    const a = Animated.timing(anim, { toValue: 1, duration, delay, easing: motion.easing.decelerate, useNativeDriver: true });
    a.start();
    return () => a.stop && a.stop();
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[style, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [y, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * One row of a list that slides in when it is `fresh` and folds away when it is
 * `leaving`, then calls onGone. `gap` is the space the list puts between rows,
 * which has to close as well. `id` resets it when a recycled row changes hands.
 */
export function FlowItem({ id, fresh = false, leaving = false, onGone, gap = 0, children }) {
  const reduced = useReducedMotion();
  const enter = useRef(new Animated.Value(fresh && !reduced ? 0 : 1)).current;
  const fold = useRef(new Animated.Value(1)).current;
  const height = useRef(0);
  const gone = useRef(onGone);
  gone.current = onGone;

  useEffect(() => {
    if (!fresh || reduced) { enter.setValue(1); return undefined; }
    enter.setValue(0);
    // Not on the native driver: these views may be mounted while it runs, and a
    // row must never be left invisible.
    const a = Animated.timing(enter, { toValue: 1, duration: motion.duration.base, easing: motion.easing.decelerate, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [id, fresh, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fold.setValue(1);
    if (!leaving) return undefined;
    const end = () => { if (gone.current) gone.current(); };
    if (reduced || !height.current) { end(); return undefined; }
    const a = Animated.timing(fold, { toValue: 0, duration: motion.duration.base, easing: motion.easing.standard, useNativeDriver: false });
    a.start(({ finished }) => { if (finished) end(); });
    return () => a.stop();
  }, [id, leaving, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const folding = leaving && height.current ? {
    height: fold.interpolate({ inputRange: [0, 1], outputRange: [0, height.current] }),
    marginBottom: fold.interpolate({ inputRange: [0, 1], outputRange: [-gap, 0] }),
    opacity: fold,
    overflow: 'hidden',
  } : { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] };
  return (
    <Animated.View pointerEvents={leaving ? 'none' : 'auto'} onLayout={(e) => { if (!leaving) height.current = e.nativeEvent.layout.height; }} style={folding}>
      {children}
    </Animated.View>
  );
}

/**
 * Wrap keyed rows in this and they slide in and fold away instead of jumping.
 * Nothing moves on first show, or when `resetKey` changes (another month, say):
 * that is a different list, not the same one with everything replaced.
 */
export function FlowList({ children, resetKey, gap = 0 }) {
  const [, redraw] = useState(0);
  const held = useRef(null);
  const now = React.Children.toArray(children).filter(React.isValidElement).map((node) => ({ key: node.key, node }));
  const same = held.current && held.current.resetKey === resetKey;
  held.current = { resetKey, rows: same ? mergeRows(held.current.rows, now) : now };
  const drop = (key) => { held.current.rows = held.current.rows.filter((r) => r.key !== key || !r.leaving); redraw((n) => n + 1); };
  return held.current.rows.map((r) => (
    <FlowItem key={r.key} id={r.key} fresh={!!r.fresh} leaving={!!r.leaving} gap={gap} onGone={() => drop(r.key)}>{r.node}</FlowItem>
  ));
}

/** A tab's content arriving: a short fade, started by `fadeInTab` on the press. */
const tabFades = {};
const tabFade = (id) => { if (!tabFades[id]) tabFades[id] = new Animated.Value(1); return tabFades[id]; };

export function fadeInTab(id) {
  const v = tabFade(id);
  v.stopAnimation();
  v.setValue(0);
  Animated.timing(v, { toValue: 1, duration: motion.duration.base, easing: motion.easing.decelerate, useNativeDriver: false }).start();
}

export function TabFade({ id, children }) {
  const v = tabFade(id);
  return <Animated.View style={{ flex: 1, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>{children}</Animated.View>;
}
