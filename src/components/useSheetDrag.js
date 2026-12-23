import { useRef } from 'react';
import { Animated, PanResponder } from 'react-native';

/**
 * Pan-to-dismiss for bottom sheets.
 *
 *   const { translateY, panHandlers } = useSheetDrag(onClose);
 *   <Animated.View style={{ transform: [{ translateY }] }}>
 *     <View {...panHandlers}>…handle/header…</View>
 *
 * Attach panHandlers to the handle/header region only when the sheet contains
 * its own ScrollView (so the two gestures don't fight); on short sheets it can
 * cover the whole container: taps still land, only vertical drags capture.
 *
 * `holdOpen()` returning true (unsaved changes) springs the sheet back and
 * calls onClose straight away, which is where the question gets asked.
 */
export function useSheetDrag(onClose, holdOpen) {
  const translateY = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const holdRef = useRef(holdOpen);
  holdRef.current = holdOpen;

  const settle = () => Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderMove: (_, g) => { if (g.dy > 0) translateY.setValue(g.dy); },
      onPanResponderRelease: (_, g) => {
        if (!(g.dy > 90 || g.vy > 0.8)) { settle(); return; }
        if (holdRef.current && holdRef.current()) {
          settle();
          if (closeRef.current) closeRef.current();
          return;
        }
        Animated.timing(translateY, { toValue: 700, duration: 180, useNativeDriver: true }).start(() => {
          translateY.setValue(0); // reset for next open
          if (closeRef.current) closeRef.current();
        });
      },
      onPanResponderTerminate: settle,
    })
  ).current;

  return { translateY, panHandlers: responder.panHandlers };
}
