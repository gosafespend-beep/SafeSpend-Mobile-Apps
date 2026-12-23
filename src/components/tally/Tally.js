import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import { motion } from '../../theme/tokens';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { onFlight } from '../../lib/flight';
import { haptics } from '../../lib/haptics';
import { PARTS, BOX } from './parts';
import { ACTS, HELLO, JOINTS, SETTLE, TAPPED, lengthOf, nextIdle, restOf } from './acts';
import { useAwake } from './useAwake';

/*
 * Tally, the shield: a jointed puppet cut from the character artwork.
 *
 * The body has real holes for eyes, with the eyeballs and eyelids behind it, so
 * the eyes look around and close properly. The arms and legs go on underneath
 * the body and swing from their joints. Everything moves with transforms and
 * opacity on the native driver, so a busy JS thread does not make it stutter.
 *
 * All positions are in the pixels of the original drawing, scaled by `s`.
 * Joints are given as numbers: React Native cannot read a decimal in
 * "57.33px" (it takes the 33), which throws the piece off the screen.
 */
const TOP = 30;
const FEET = 1200;
const LEFT = 205;
const WIDE = 844;
const SHOULDER = { L: [334, 692], R: [920, 692] };
const HIP = [627, 940];

const EASE = { out: motion.easing.decelerate, in: Easing.in(Easing.quad), both: Easing.inOut(Easing.quad) };
const timing = (v, toValue, duration, ease = 'both') => Animated.timing(v, { toValue, duration, easing: EASE[ease], useNativeDriver: true });

export default function Tally({ mood = 'safe', height = 120, win = false, watch = false, style }) {
  const reduced = useReducedMotion();
  const s = height / (FEET - TOP);
  const joint = useRef(null);
  if (!joint.current) joint.current = Object.fromEntries([...JOINTS.map((j) => [j, new Animated.Value(restOf(mood, j))]), ['breath', new Animated.Value(0)], ['pop', new Animated.Value(0)]]);
  const j = joint.current;
  const running = useRef(null);
  const busyUntil = useRef(0);
  const taps = useRef(0);

  // Plays one act. Joints it does not use return to rest, so acts can interrupt.
  const play = (name) => {
    if (running.current) running.current.stop();
    busyUntil.current = Date.now() + lengthOf(name);
    running.current = Animated.parallel(JOINTS.map((n) => {
      const keys = ACTS[name][n] || [];
      return Animated.sequence([...keys.map(([to, ms, ease]) => timing(j[n], to, ms, ease)), timing(j[n], restOf(mood, n), keys.length ? SETTLE : 140)]);
    }), { stopTogether: false });
    running.current.start();
  };

  const awake = useAwake(reduced);
  const greeted = useRef(false);
  useEffect(() => {
    if (reduced) {
      if (running.current) running.current.stop();
      JOINTS.forEach((n) => { j[n].stopAnimation(); j[n].setValue(restOf(mood, n)); });
      j.breath.stopAnimation(); j.breath.setValue(0); j.pop.stopAnimation(); j.pop.setValue(1);
      return undefined;
    }
    if (!awake) return undefined;
    const since = Date.now();
    let timer;
    j.breath.setValue(0);
    const breathing = Animated.loop(Animated.sequence([timing(j.breath, 1, mood === 'steady' ? 1500 : 950), timing(j.breath, 0, mood === 'steady' ? 1500 : 950)]));
    breathing.start();
    const idle = () => {
      const next = nextIdle(mood, Date.now() - since);
      timer = setTimeout(() => { if (Date.now() >= busyUntil.current) play(next.act); idle(); }, Math.max(next.after, busyUntil.current - Date.now() + 500));
    };
    if (!greeted.current) {
      greeted.current = true;
      Animated.spring(j.pop, { toValue: 1, friction: 5.5, tension: 130, useNativeDriver: true }).start();
      timer = setTimeout(() => { play(win && mood === 'safe' ? 'cheer' : HELLO[mood] || 'wave'); idle(); }, 260);
    } else idle();
    return () => { clearTimeout(timer); breathing.stop(); if (running.current) running.current.stop(); };
  }, [reduced, awake]); // eslint-disable-line react-hooks/exhaustive-deps

  // On Home: watch an amount fly into the number, and be glad if it is income.
  useEffect(() => {
    if (!watch || reduced) return undefined;
    let timer;
    const off = onFlight((entry) => {
      play('follow');
      clearTimeout(timer);
      if (entry.income && mood === 'safe') timer = setTimeout(() => play('jump'), 720);
    });
    return () => { off(); clearTimeout(timer); };
  }, [watch, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const poke = () => {
    haptics.tap();
    if (reduced) return;
    const list = TAPPED[mood] || TAPPED.safe;
    play(list[taps.current++ % list.length]);
  };

  const look = useMemo(() => {
    const to = (v, a, b, more) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b], ...more });
    const both = (v, r) => v.interpolate({ inputRange: [-1, 1], outputRange: [-r, r] });
    const deg = (v, sign) => v.interpolate({ inputRange: [-180, 180], outputRange: [`${-180 * sign}deg`, `${180 * sign}deg`] });
    const clamp = { extrapolate: 'clamp' };
    const breathArm = to(j.breath, 0, 5);
    // The shield is wide, so a raised arm slides its shoulder out and up along
    // the edge. Otherwise the hand would vanish behind the body.
    const slide = (v, by) => v.interpolate({ inputRange: [0, 40, 126], outputRange: [0, by * 0.12, by], extrapolate: 'clamp' });
    const arm = (v, sign) => ({ transform: [{ translateX: slide(v, -46 * s * sign) }, { translateY: slide(v, -84 * s) }, { rotate: deg(Animated.add(v, breathArm), sign) }] });
    // Worried eyebrows rise in the middle; steady ones lie flat.
    const slant = mood === 'caution' ? 13 : mood === 'steady' ? -16 : 0;
    return {
      root: { opacity: to(j.pop, 0, 1, clamp), transform: [
        { translateY: to(j.hop, 0, -210 * s) }, { scale: to(j.pop, 0.6, 1) },
        { scaleX: to(j.squash, 1, 1.07) }, { scaleY: to(j.squash, 1, 0.88) },
      ] },
      upper: { transform: [
        { translateY: Animated.add(to(j.breath, 0, -13 * s), both(j.dip, 22 * s)) },
        { rotate: j.sway.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '7deg'] }) },
      ] },
      armL: arm(j.armL, 1),
      armR: arm(j.armR, -1),
      legL: { transform: [{ translateY: to(j.legL, 0, -34 * s) }, { rotate: to(j.legL, '0deg', '7deg') }] },
      legR: { transform: [{ translateY: to(j.legR, 0, -34 * s) }, { rotate: to(j.legR, '0deg', '-7deg') }] },
      iris: { transform: [{ translateX: both(j.gazeX, 17 * s) }, { translateY: both(j.gazeY, 15 * s) }] },
      lidU: { transform: [{ translateY: to(j.lid, -182 * s, 0) }] },
      lidD: { transform: [{ translateY: Animated.add(j.lid.interpolate({ inputRange: [0.55, 1], outputRange: [0, 1], ...clamp }), j.squint).interpolate({ inputRange: [0, 1], outputRange: [84 * s, 0], ...clamp }) }] },
      browL: { transform: [{ translateY: both(j.brow, -20 * s) }, { rotate: `${-slant}deg` }] },
      browR: { transform: [{ translateY: both(j.brow, -20 * s) }, { rotate: `${slant}deg` }] },
      smile: { opacity: to(j.smile, 0, 1, clamp) },
      open: { opacity: to(j.open, 0, 1, clamp), transform: [{ scaleY: to(j.open, 0.4, 1, clamp) }] },
      flat: { opacity: to(Animated.add(j.smile, j.open), 1, 0, clamp) },
      joyL: { opacity: to(j.joyL, 0, 1, clamp) },
      joyR: { opacity: to(j.joyR, 0, 1, clamp) },
    };
  }, [s, mood]); // eslint-disable-line react-hooks/exhaustive-deps

  const skin = PARTS[mood] || PARTS.safe;
  // `pivot` is the joint a piece turns around, in drawing pixels.
  const part = (name, source, moves, pivot) => {
    const [x, y, w, h] = BOX[name];
    return (
      <Animated.Image
        key={name} source={source} accessible={false} fadeDuration={0} resizeMode="stretch"
        style={[{ position: 'absolute', left: (x - LEFT) * s, top: (y - TOP) * s, width: w * s, height: h * s }, pivot && { transformOrigin: [(pivot[0] - x) * s, (pivot[1] - y) * s, 0] }, moves]}
      />
    );
  };
  const fill = { position: 'absolute', left: 0, top: 0, width: WIDE * s, height };

  return (
    <Pressable onPress={poke} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: WIDE * s, height }, style]}>
      <Animated.View style={[fill, { transformOrigin: [(WIDE * s) / 2, height, 0] }, look.root]}>
        {part('legL', skin.legL, look.legL, [552, 890])}
        {part('legR', skin.legR, look.legR, [702, 890])}
        <Animated.View style={[fill, { transformOrigin: [(HIP[0] - LEFT) * s, (HIP[1] - TOP) * s, 0] }, look.upper]}>
          {part('armL', skin.armL, look.armL, SHOULDER.L)}
          {part('armR', skin.armR, look.armR, SHOULDER.R)}
          {part('white', PARTS.white)}
          {part('iris', skin.iris, look.iris)}
          {part('rim', PARTS.rim)}
          {part('lidD', skin.lidD, look.lidD)}
          {part('lidU', skin.lidU, look.lidU)}
          {part('body', skin.body)}
          {skin.joyL ? part('joyL', skin.joyL, look.joyL) : null}
          {skin.joyR ? part('joyR', skin.joyR, look.joyR) : null}
          {part('browL', PARTS.browL, look.browL)}
          {part('browR', PARTS.browR, look.browR)}
          {part('smile', PARTS.smile, look.smile)}
          {part('flat', PARTS.flat, look.flat)}
          {part('open', PARTS.open, look.open, [627, 548])}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}
