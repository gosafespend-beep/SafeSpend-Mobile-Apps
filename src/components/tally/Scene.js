import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { haptics } from '../../lib/haptics';
import { SCENES } from './parts';
import { LIVELY } from './acts';
import { useAwake } from './useAwake';

const ease = Easing.inOut(Easing.quad);
const timing = (v, toValue, duration, easing = ease) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true });

/*
 * Where a juggled ball is at each twelfth of its trip: up from the left hand,
 * over the top, down into the right hand, and back behind the body. Centres, in
 * the pixels of the picture. The first, fourth, seventh and tenth are where the
 * four balls sit when nothing moves.
 */
const TRIP = [[54, 194], [72, 128], [108, 84], [155, 57], [220, 28], [295, 26], [363, 48], [420, 84], [464, 132], [487, 193], [340, 250], [190, 250]];
const ROUND = 1700;
const at = (k, axis) => TRIP[((k % 12) + 12) % 12][axis];
const STEPS = Array.from({ length: 13 }, (_, i) => i / 12);

/**
 * Tally in a drawn scene, holding something. The pose is a picture, so the life
 * is in the whole of it: it breathes, leans, blinks and jumps, and the juggler
 * juggles. Same manners as the puppet: lively at first, then quiet.
 */
export default function Scene({ name, height = 120, width, style }) {
  const reduced = useReducedMotion();
  const awake = useAwake(reduced);
  const { source, size, blink, blinkSource, balls } = SCENES[name];
  const s = height / size[1];
  const v = useRef(null);
  if (!v.current) v.current = Object.fromEntries(['pop', 'breath', 'lean', 'squash', 'hop', 'lid', 'round'].map((n) => [n, new Animated.Value(0)]));
  const j = v.current;
  const popped = useRef(false);

  const jump = (big = 1) => {
    Animated.parallel([
      Animated.sequence([timing(j.squash, 0.9, 100), timing(j.squash, -0.8, 130), timing(j.squash, 0, 130), timing(j.squash, 0.7, 90), timing(j.squash, 0, 170)]),
      Animated.sequence([timing(j.hop, 0, 100), timing(j.hop, big, 190, Easing.out(Easing.cubic)), timing(j.hop, 0, 170, Easing.in(Easing.quad))]),
    ]).start();
  };
  const lean = (by) => Animated.sequence([timing(j.lean, by, 320), Animated.delay(500), timing(j.lean, 0, 340)]).start();
  const shut = (times = 1) => Animated.sequence(Array.from({ length: times }).flatMap(() => [timing(j.lid, 1, 40), Animated.delay(80), timing(j.lid, 0, 50), Animated.delay(90)])).start();

  useEffect(() => {
    if (reduced) { Object.values(j).forEach((x) => { x.stopAnimation(); x.setValue(0); }); j.pop.setValue(1); return undefined; }
    if (!awake) return undefined;
    const since = Date.now();
    let timer;
    if (!popped.current) { popped.current = true; Animated.spring(j.pop, { toValue: 1, friction: 5.5, tension: 130, useNativeDriver: true }).start(); }
    j.breath.setValue(0);
    const breathing = Animated.loop(Animated.sequence([timing(j.breath, 1, 950), timing(j.breath, 0, 950)]));
    breathing.start();
    j.round.setValue(0);
    const juggling = balls ? Animated.loop(timing(j.round, 1, ROUND, Easing.linear), { iterations: Math.round(LIVELY / ROUND) }) : null;
    if (juggling) juggling.start();
    const idle = () => {
      const lively = Date.now() - since < LIVELY;
      timer = setTimeout(() => {
        const roll = Math.random();
        if (!lively || roll < 0.45) shut(roll < 0.15 ? 2 : 1);
        else if (roll < 0.9) lean(roll < 0.68 ? -1 : 1);
        else jump(0.5);
        idle();
      }, lively ? 1000 + Math.random() * 1400 : 2600 + Math.random() * 3000);
    };
    idle();
    return () => { clearTimeout(timer); breathing.stop(); if (juggling) juggling.stop(); };
  }, [reduced, awake]); // eslint-disable-line react-hooks/exhaustive-deps

  const look = useMemo(() => {
    const to = (x, a, b) => x.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
    return {
      opacity: j.pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [
        { translateY: to(j.hop, 0, -height * 0.16) }, { rotate: j.lean.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '4deg'] }) }, { scale: to(j.pop, 0.6, 1) },
        { scaleX: to(j.squash, 1, 1.06) }, { scaleY: Animated.multiply(to(j.squash, 1, 0.9), to(j.breath, 1, 1.03)) },
      ],
    };
  }, [height]); // eslint-disable-line react-hooks/exhaustive-deps

  const w = size[0] * s;
  const put = ([x, y, bw, bh]) => ({ position: 'absolute', left: x * s, top: y * s, width: bw * s, height: bh * s });
  return (
    <Pressable onPress={() => { haptics.tap(); if (!reduced) { jump(); shut(); } }} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: width || w, height, alignItems: 'center' }, style]}>
      <Animated.View style={[{ width: w, height, transformOrigin: [w / 2, height, 0] }, look]}>
        {(balls || []).map((b, i) => {
          const start = i * 3;
          const move = (axis) => j.round.interpolate({ inputRange: STEPS, outputRange: STEPS.map((_, k) => (at(start + k, axis) - at(start, axis)) * s) });
          return <Animated.Image key={b.name} source={b.source} fadeDuration={0} resizeMode="stretch" accessible={false} style={[put(b.box), { transform: [{ translateX: move(0) }, { translateY: move(1) }] }]} />;
        })}
        <Animated.Image source={source} fadeDuration={0} resizeMode="stretch" accessible={false} style={{ position: 'absolute', left: 0, top: 0, width: w, height }} />
        {blink ? <View style={put(blink)}><Animated.Image source={blinkSource} fadeDuration={0} resizeMode="stretch" accessible={false} style={{ width: blink[2] * s, height: blink[3] * s, opacity: j.lid }} /></View> : null}
      </Animated.View>
    </Pressable>
  );
}
