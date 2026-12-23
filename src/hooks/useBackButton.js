import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android's Back button on screens outside the navigator, where it would
 * otherwise close the app. `handler` returns true when it dealt with the press.
 */
export function useBackButton(handler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => latest.current() === true);
    return () => sub.remove();
  }, []);
}
