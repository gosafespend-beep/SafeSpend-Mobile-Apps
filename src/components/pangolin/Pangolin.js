import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import { motion } from '../../theme/tokens';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { onFlight } from '../../lib/flight';
import { haptics } from '../../lib/haptics';
import { PARTS } from './parts';
import { ACTS, HELLO, JOINTS, LIVELY, SETTLE, TAPPED, talkOf, lengthOf, nextIdle, restOf } from './acts';
import { useAwake } from './useAwake';

/*
 * The pangolin: a jointed puppet, drawn by scripts/pangolin/draw.js.
 *
 * She sits up holding `thing`, or in a tight month curls round the coin with her
 * face looking out. She faces you, and turns aside only to look at something.
 * `facing="right"` puts her body, and what she turns to, on the other side.
 * When `says` changes she speaks; `onPoke` hears a tap. The same animal is in every scene; only what it holds
 * changes. Everything moves with transforms and opacity on the native driver,
 * so a busy JS thread does not make it stutter.
 *
 * All positions are on the 200 x 200 board of the drawing, scaled by `s`.
 * Joints are given as numbers: React Native cannot read a decimal in "57.33px"
 * (it takes the 33), which throws the piece off the screen.
 */
const TOP = 16;
const FLOOR = 197;
const LEFT = 6;
const WIDE = 188;
const CHIPS = ['chip1', 'chip2', 'chip3', 'chip4'];

const EASE = { out: motion.easing.decelerate, in: Easing.in(Easing.quad), both: Easing.inOut(Easing.quad), line: Easing.linear };
const timing = (v, toValue, duration, ease = 'both') => Animated.timing(v, { toValue, duration, easing: EASE[ease], useNativeDriver: true });
// How wide a coin looks at each eighth of a turn. Never quite nothing.
const FLIPS = Array.from({ length: 17 }, (_, i) => i / 8);
const FLAT = FLIPS.map((t) => Math.max(0.08, Math.abs(Math.cos(2 * Math.PI * t))));

export default function Pangolin({ mood = 'safe', thing, height = 120, win = false, watch = false, facing = 'left', says, onPoke, style }) {
  const reduced = useReducedMotion();
  const s = height / (FLOOR - TOP);
  // New joints when motion is turned off, standing at rest and in full view:
  // stopping the old ones can leave them wherever they had got to, which hid her.
  const j = useMemo(() => Object.fromEntries([...JOINTS.map((n) => [n, new Animated.Value(restOf(mood, n))]), ['breath', new Animated.Value(0)], ['pop', new Animated.Value(reduced ? 1 : 0)]]), [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // It breathes all the while it is lively, then only as it blinks: endless
  // breathing would redraw the screen 60 times a second for as long as it is open.
  const since = useRef(0);
  const breathing = useRef(null);
  const breathe = (times) => {
    const half = mood === 'steady' ? 1500 : 1050;
    if (breathing.current) breathing.current.stop();
    breathing.current = Animated.loop(Animated.sequence([timing(j.breath, 1, half), timing(j.breath, 0, half)]), { iterations: times || Math.ceil(LIVELY / (half * 2)) });
    breathing.current.start();
  };
  const perkUp = () => { since.current = Date.now(); breathe(); };

  const awake = useAwake(reduced);
  const greeted = useRef(false);
  useEffect(() => {
    if (reduced) { greeted.current = false; return undefined; }
    if (!awake) return undefined;
    let timer;
    perkUp();
    const idle = () => {
      const next = nextIdle(mood, Date.now() - since.current);
      timer = setTimeout(() => {
        if (Date.now() >= busyUntil.current) play(next.act);
        if (Date.now() - since.current > LIVELY) breathe(1);
        idle();
      }, Math.max(next.after, busyUntil.current - Date.now() + 500));
    };
    if (!greeted.current) {
      greeted.current = true;
      Animated.spring(j.pop, { toValue: 1, friction: 5.5, tension: 130, useNativeDriver: true }).start();
      timer = setTimeout(() => { play(win && mood === 'safe' ? 'cheer' : says ? talkOf(mood) : HELLO[mood]); idle(); }, 260);
    } else { play('notice'); idle(); }
    return () => { clearTimeout(timer); if (breathing.current) breathing.current.stop(); if (running.current) running.current.stop(); };
  }, [reduced, awake]); // eslint-disable-line react-hooks/exhaustive-deps

  const said = useRef(says);
  useEffect(() => {
    if (said.current === says) return;
    said.current = says;
    if (says && awake) play(talkOf(mood));
  }, [says]); // eslint-disable-line react-hooks/exhaustive-deps

  // On Home: watch an amount fly into the number, and be glad if it is income.
  useEffect(() => {
    if (!watch || reduced) return undefined;
    let timer;
    const off = onFlight((entry) => {
      play('follow');
      clearTimeout(timer);
      if (entry.income && mood === 'safe') timer = setTimeout(() => play('somersault'), 760);
    });
    return () => { off(); clearTimeout(timer); };
  }, [watch, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const poke = () => {
    haptics.tap();
    if (onPoke && onPoke()) { if (Date.now() - since.current > LIVELY && !reduced) perkUp(); return; } // she answers with words
    if (reduced) return;
    if (Date.now() - since.current > LIVELY) perkUp();
    const list = TAPPED[mood];
    play(list[taps.current++ % list.length]);
  };

  const look = useMemo(() => {
    const to = (v, a, b, more) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b], ...more });
    const both = (v, r) => v.interpolate({ inputRange: [-1, 1], outputRange: [-r, r] });
    const deg = (v) => v.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] });
    const lean = (v, d) => v.interpolate({ inputRange: [-1, 1], outputRange: [`${-d}deg`, `${d}deg`] });
    const clamp = { extrapolate: 'clamp' };
    const eye = { opacity: to(j.joy, 1, 0, clamp), transform: [{ translateX: both(j.gazeX, 2.3 * s) }, { translateY: both(j.gazeY, 1.9 * s) }, { scaleY: to(j.lid, 1, 0.18, clamp) }] };
    return {
      root: { opacity: to(j.pop, 0, 1, clamp), transform: [
        { translateY: to(j.hop, 0, -34 * s) }, { scale: to(j.pop, 0.6, 1) }, { scaleX: to(j.squash, 1, 1.07) }, { scaleY: to(j.squash, 1, 0.88) },
      ] },
      stand: { opacity: to(j.ball, 1, 0, clamp) },
      ball: { opacity: to(j.ball, 0, 1, clamp), transform: [{ rotate: to(j.roll, '0deg', '360deg') }] },
      tail: { transform: [{ rotate: deg(Animated.add(j.tail, to(j.breath, 0, 3))) }] },
      upper: { transform: [{ translateY: Animated.add(to(j.breath, 0, -1.6 * s), both(j.dip, 3 * s)) }, { rotate: lean(j.sway, 6) }] },
      head: { opacity: j.you.interpolate({ inputRange: [0, 0.5, 0.6, 1], outputRange: [1, 1, 0, 0] }), transform: [{ rotate: deg(Animated.add(j.head, to(j.breath, 0, 1.5))) }, { scaleX: to(j.you, 1, 0.6, clamp) }] },
      you: { opacity: j.you.interpolate({ inputRange: [0, 0.4, 0.5, 1], outputRange: [0, 0, 1, 1] }), transform: [{ rotate: deg(Animated.multiply(Animated.add(j.head, to(j.breath, 0, 1.5)), 0.7)) }, { scaleX: to(j.you, 0.6, 1, clamp) }] },
      armOut: { transform: [{ rotate: deg(j.arm) }] },
      armFree: { transform: [{ rotate: deg(j.paw) }] },
      // The coin sits in the hand until it is thrown, then goes up past the nose.
      coin: { transform: [{ translateX: to(j.toss, 0, -17 * s) }, { translateY: Animated.add(to(j.toss, 0, -92 * s), j.arm.interpolate({ inputRange: [-20, 20], outputRange: [9 * s, -9 * s] })) }, { scaleX: j.turn.interpolate({ inputRange: FLIPS, outputRange: FLAT }) }] },
      thing: { transform: [{ translateY: Animated.multiply(j.thing, j.thing).interpolate({ inputRange: [0, 1], outputRange: [0, -4 * s] }) }, { rotate: lean(j.thing, 9) }] },
      chips: CHIPS.map((_, i) => ({ transform: [{ translateX: both(j.thing, (i + 1) * 2.6 * s) }, { translateY: j.arm.interpolate({ inputRange: [-20, 20], outputRange: [9 * s, -9 * s] }) }] })),
      eye,
      joy: { opacity: to(j.joy, 0, 1, clamp) },
      brow: { transform: [{ translateY: both(j.brow, -2.6 * s) }] },
      smile: { opacity: to(j.smile, 0, 1, clamp) },
      open: { opacity: to(j.open, 0, 1, clamp), transform: [{ scaleY: to(j.open, 0.4, 1, clamp) }] },
      flat: { opacity: to(Animated.add(j.smile, j.open), 1, 0, clamp) },
      // Curled up
      shell: { transform: [{ scale: to(j.breath, 1, 1.018) }] },
      face: { transform: [{ translateX: both(j.peek, -5 * s) }, { translateY: both(j.peek, -2 * s) }, { rotate: deg(j.head) }] },
      wrap: { transform: [{ translateY: to(j.breath, 0, 0.8 * s) }, { rotate: deg(Animated.multiply(j.tail, -0.6)) }] },
    };
  }, [s, j]); // eslint-disable-line react-hooks/exhaustive-deps

  // `pivot` is the joint a piece turns around, on the board.
  const part = (name, moves, pivot) => {
    const { source, box: [x, y, w, h] } = PARTS[name];
    return (
      <Animated.Image
        key={name} source={source} accessible={false} fadeDuration={0} resizeMode="stretch"
        style={[{ position: 'absolute', left: (x - LEFT) * s, top: (y - TOP) * s, width: w * s, height: h * s }, pivot && { transformOrigin: [(pivot[0] - x) * s, (pivot[1] - y) * s, 0] }, moves]}
      />
    );
  };
  const group = (x, y, moves) => [{ position: 'absolute', left: 0, top: 0, width: WIDE * s, height, transformOrigin: [(x - LEFT) * s, (y - TOP) * s, 0] }, moves];

  const sitting = () => {
    const out = mood === 'safe' || mood === 'saving' || mood === 'balancing';
    return (
      <>
        <Animated.View style={group(104, 116, look.stand)}>
          {part('tail', look.tail, [136, 164])}
          <Animated.View style={group(96, 180, look.upper)}>
            {part('body')}
            {out ? part('armFree', look.armFree, [84, 134]) : part('armUnder')}
            {mood === 'balancing' ? CHIPS.map((n, i) => part(n, look.chips[i])) : null}
            {out ? part('armOut', look.armOut, [72, 112]) : part(thing || 'coinHeld', look.thing)}
            {out ? null : part('armOver')}
            <Animated.View style={group(94, 82, look.head)}>
              {part('head')}
              {part('eye', look.eye)}
              {part('joy', look.joy)}
              {mood === 'caution' ? part('brow', look.brow) : null}
              {part('smile', look.smile)}
              {part('flat', look.flat)}
              {part('open', look.open, [47, 78])}
            </Animated.View>
            <Animated.View style={group(81, 92, look.you)}>
              {part('you')}
              {part('eyes', look.eye)}
              {part('joys', look.joy)}
              {mood === 'caution' ? part('brows', look.brow) : null}
              {part('smiles', look.smile)}
              {part('flats', look.flat)}
              {part('opens', look.open, [81, 93])}
            </Animated.View>
          </Animated.View>
          {part('feet')}
          {mood === 'saving' ? part('jar') : null}
          {mood === 'safe' || mood === 'saving' ? part('coin', look.coin) : null}
        </Animated.View>
        {part('ball', look.ball, [104, 118])}
      </>
    );
  };
  const curled = () => (
    <>
      {part('shell', look.shell, [104, 176])}
      {part('coinSafe')}
      <Animated.View style={group(100, 122, look.face)}>
        {part('youIn')}
        {part('eyesIn', look.eye)}
        {part('smilesIn', look.smile)}
        {part('flatsIn', look.flat)}
      </Animated.View>
      {part('wrap', look.wrap, [150, 160])}
    </>
  );

  return (
    <Pressable onPress={poke} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: WIDE * s, height }, style]}>
      <Animated.View style={[{ width: WIDE * s, height }, facing === 'right' && { transform: [{ scaleX: -1 }] }]}>
        <Animated.View style={group(100, FLOOR - 8, look.root)}>{mood === 'steady' ? curled() : sitting()}</Animated.View>
      </Animated.View>
    </Pressable>
  );
}
