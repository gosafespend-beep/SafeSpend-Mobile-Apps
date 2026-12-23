import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { c, motion } from '../theme/tokens';
import { useReducedMotion } from '../hooks/useReducedMotion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const LENGTH = 15; // of the tick stroke below

/** The round tick box on a bill. The circle fills, then the tick draws itself. */
export function PaidTick({ paid, late }) {
  const reduced = useReducedMotion();
  const fill = useRef(new Animated.Value(paid ? 1 : 0)).current;
  const draw = useRef(new Animated.Value(paid ? 1 : 0)).current;
  const was = useRef(paid);
  useEffect(() => {
    if (was.current === paid) return undefined;
    was.current = paid;
    const to = paid ? 1 : 0;
    if (reduced) { fill.setValue(to); draw.setValue(to); return undefined; }
    const a = paid
      ? Animated.parallel([
        Animated.spring(fill, { toValue: 1, friction: 5, tension: 180, useNativeDriver: false }),
        Animated.timing(draw, { toValue: 1, delay: 90, duration: motion.duration.base, easing: motion.easing.decelerate, useNativeDriver: false }),
      ])
      : Animated.parallel([fill, draw].map((v) => Animated.timing(v, { toValue: 0, duration: motion.duration.fast, easing: motion.easing.standard, useNativeDriver: false })));
    a.start();
    return undefined;
  }, [paid, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: paid ? c('income') : late ? c('expense') : c('fgMuted'), alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: c('income'), opacity: fill.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: fill }] }} />
      <View>
        <Svg width={16} height={16} viewBox="0 0 16 16">
          <AnimatedPath d="M3.2 8.4 L6.6 11.6 L12.8 4.8" stroke={c('onPrimary')} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none"
            strokeDasharray={`${LENGTH} ${LENGTH}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [LENGTH, 0] })} opacity={draw.interpolate({ inputRange: [0, 0.05], outputRange: [0, 1], extrapolate: 'clamp' })} />
        </Svg>
      </View>
    </View>
  );
}

/** A wash of green behind a row at the moment it is paid, which then fades. */
export function PaidWash({ paid }) {
  const reduced = useReducedMotion();
  const wash = useRef(new Animated.Value(0)).current;
  const was = useRef(paid);
  useEffect(() => {
    if (was.current === paid) return;
    was.current = paid;
    if (!paid || reduced) { wash.setValue(0); return; }
    Animated.sequence([
      Animated.timing(wash, { toValue: 1, duration: motion.duration.fast, useNativeDriver: true }),
      Animated.timing(wash, { toValue: 0, duration: motion.duration.celebrate, easing: motion.easing.standard, useNativeDriver: true }),
    ]).start();
  }, [paid, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c('income', 0.16), opacity: wash }} />;
}
