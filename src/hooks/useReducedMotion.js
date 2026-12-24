import { useState, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

// The last answer, so a screen opened later is right from its first frame.
let known = false;

/**
 * True when the OS "reduce motion" accessibility setting is on. Every motion
 * primitive consults this and degrades to a snap / cross-fade, so animation is
 * never forced on users who've opted out (accessibility + battery).
 */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(known);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { known = !!v; if (mounted) setReduced(known); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { known = !!v; setReduced(known); });
    return () => { mounted = false; sub?.remove?.(); };
  }, []);
  return reduced;
}
