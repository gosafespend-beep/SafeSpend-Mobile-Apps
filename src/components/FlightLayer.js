import React, { useEffect, useRef, useState } from 'react';
import { Animated, Text, View, useWindowDimensions } from 'react-native';
import { c, num, motion, shadow } from '../theme/tokens';
import { onFlight, LIFT, TRAVEL } from '../lib/flight';

const CHIP_W = 200;

/** Draws the amount on its way from the Add form to Safe to Spend. */
export default function FlightLayer() {
  const { width, height } = useWindowDimensions();
  const [chip, setChip] = useState(null); // { text, income, to: { x, y } }
  const go = useRef(new Animated.Value(0)).current;
  useEffect(() => onFlight((next) => { go.setValue(0); setChip({ ...next, id: Date.now() }); }), [go]);
  useEffect(() => {
    if (!chip) return undefined;
    const a = Animated.timing(go, { toValue: 1, delay: LIFT, duration: TRAVEL, easing: motion.easing.breath, useNativeDriver: true });
    a.start(({ finished }) => { if (finished) setChip(null); });
    return () => a.stop();
  }, [chip?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!chip) return null;

  const from = { x: width / 2, y: height - 190 };
  const dx = chip.to.x - from.x;
  const dy = chip.to.y - from.y;
  const tone = chip.income ? c('income') : c('fg');
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 55 }}>
      <Animated.View
        style={{
          position: 'absolute', left: from.x - CHIP_W / 2, top: from.y - 20, width: CHIP_W, alignItems: 'center',
          opacity: go.interpolate({ inputRange: [0, 0.08, 0.82, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            // Sideways late, upwards early: the path bends instead of running straight.
            { translateX: go.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, dx * 0.25 + 26, dx] }) },
            { translateY: go.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, dy * 0.62, dy] }) },
            { scale: go.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.8, 1.08, 0.7] }) },
          ],
        }}
      >
        <View style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 999, backgroundColor: c('surfaceElevated'), borderWidth: 1, borderColor: c('border'), ...shadow(3) }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[num(700), { fontSize: 17, color: tone }]}>{chip.text}</Text>
        </View>
      </Animated.View>
    </View>
  );
}
