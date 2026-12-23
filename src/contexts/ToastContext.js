import React, { createContext, useContext, useState, useRef, useCallback } from 'react';
import { View, Text, Pressable, Animated, AccessibilityInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { c, ff, shadow } from '../theme/tokens';
import { Icon } from '../components';
import Mascot from '../components/Mascot';

/** How long a message with an Undo stays. Nothing may become final before then. */
export const UNDO_MS = 6000;

const ToastContext = createContext({ show: () => {} });

/**
 * Global toast/snackbar. One toast at a time, bottom of screen above the tab
 * bar. Non-blocking success/undo feedback — Alert stays reserved for
 * destructive confirmations.
 *
 *   const { show } = useToast();
 *   show('Saved');
 *   show('Transaction deleted', { action: 'Undo', onAction: restore });
 */
export function ToastProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(null); // { message, icon, action, onAction }
  const anim = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef(null);

  const hide = useCallback(() => {
    clearTimeout(hideTimer.current);
    Animated.timing(anim, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => setToast(null));
  }, [anim]);

  const show = useCallback((message, { icon = 'check', mascot, action, onAction, duration = 2600 } = {}) => {
    clearTimeout(hideTimer.current);
    setToast({ message, icon, mascot, action, onAction, id: Date.now() });
    // Something half-saved should not feel like a success.
    const kind = icon === 'alertTriangle' ? 'Warning' : 'Success';
    Haptics.notificationAsync(Haptics.NotificationFeedbackType[kind]).catch(() => {});
    AccessibilityInfo.announceForAccessibility(message);
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
    // Undo toasts linger a little longer so the action is actually reachable.
    hideTimer.current = setTimeout(hide, action ? Math.max(duration, UNDO_MS) : Math.max(duration, message.length * 70));
  }, [anim, hide]);

  const runAction = () => {
    const fn = toast?.onAction;
    hide();
    if (fn) fn();
  };

  const tone = toast?.icon === 'alertTriangle' ? 'warning' : 'income';

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute', left: 14, right: 14, bottom: 96 + insets.bottom, zIndex: 60,
            opacity: anim,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
          }}
        >
          {/* Standing on the message, for a real win. */}
          {toast.mascot ? <Mascot key={toast.id} name={toast.mascot} height={104} win style={{ alignSelf: 'center', marginBottom: -7, zIndex: 1 }} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 13, backgroundColor: c('surfaceElevated'), borderWidth: 1, borderColor: c('border'), ...shadow(3) }}>
            <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: c(tone, 0.16), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={toast.icon} size={14} color={c(tone)} stroke={2.4} />
            </View>
            <Text style={{ flex: 1, fontSize: 15, lineHeight: 20, fontFamily: ff.med, color: c('fg') }} numberOfLines={4}>{toast.message}</Text>
            {toast.action ? (
              <Pressable onPress={runAction} hitSlop={14} accessibilityRole="button" accessibilityLabel={toast.action}>
                <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('primary') }}>{toast.action}</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
