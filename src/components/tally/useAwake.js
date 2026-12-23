import { useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

/**
 * Whether the character should be moving: the app is open and its screen is the
 * one in front. Off-screen it stands still, so it costs no battery. Outside
 * navigation (the lock screen, a message, onboarding) there is no screen to ask.
 */
export function useAwake(reduced) {
  const navigation = useContext(NavigationContext);
  const [inFront, setInFront] = useState(() => (navigation?.isFocused ? navigation.isFocused() : true));
  const [open, setOpen] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    setInFront(navigation.isFocused());
    const offs = [navigation.addListener('focus', () => setInFront(true)), navigation.addListener('blur', () => setInFront(false))];
    return () => offs.forEach((off) => off());
  }, [navigation]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setOpen(state !== 'background'));
    return () => sub?.remove?.();
  }, []);
  return inFront && open && !reduced;
}
