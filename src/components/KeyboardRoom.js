import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, TextInput, View, useWindowDimensions } from 'react-native';

const android = Platform.OS === 'android';

/** How tall the keyboard is while it is up, else 0. */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(android ? 'keyboardDidShow' : 'keyboardWillShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(android ? 'keyboardDidHide' : 'keyboardWillHide', () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

/**
 * Fills the screen and makes room for the keyboard, on both systems.
 *
 * Android used to shrink the window itself. An app that draws behind the system
 * bars, as Android 15 and later require, has to do it, or the keyboard covers
 * whatever is at the bottom: Save buttons, the coach's message box.
 *
 * `offset` is the height of anything fixed above it (iOS only needs telling).
 * `bottom` is the space kept under the content while the keyboard is down.
 */
export function KeyboardRoom({ children, style, offset = 0, bottom = 0 }) {
  const ref = useRef(null);
  const { height: windowHeight } = useWindowDimensions();
  const [covered, setCovered] = useState(0);

  useEffect(() => {
    if (!android) return undefined;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const { screenY } = e.endCoordinates;
      // Every use of this reaches the bottom of the screen, so that is where to
      // count from. Measuring falls short by the status bar on some screens; it
      // is only for an app sharing the screen with another.
      const screen = Dimensions.get('screen').height;
      if (windowHeight > screen * 0.75) { setCovered(Math.max(0, Math.round(screen - screenY))); return; }
      ref.current?.measureInWindow((x, y, w, h) => setCovered(Math.max(0, Math.round(y + h - screenY))));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setCovered(0));
    return () => { show.remove(); hide.remove(); };
  }, [windowHeight]);

  if (android) {
    return <View ref={ref} collapsable={false} style={[{ flex: 1 }, style, { paddingBottom: covered || bottom }]}>{children}</View>;
  }
  // Its own padding replaces `paddingBottom`, so the space goes on a view inside.
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset} style={[{ flex: 1 }, style]}>
      {bottom ? <View style={{ flex: 1, paddingBottom: bottom }}>{children}</View> : children}
    </KeyboardAvoidingView>
  );
}

/**
 * Keeps the field being typed in clear of whatever is under the scroller. The
 * system scrolls only until its last pixel shows, tight against the Save button.
 *
 *   <ScrollView {...useClearOfKeyboard()} />
 */
export function useClearOfKeyboard(space = 36) {
  const ref = useRef(null);
  const offset = useRef(0);
  useEffect(() => {
    let timer;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(timer);
      // After the scroller has shrunk to make room.
      timer = setTimeout(() => {
        const field = TextInput.State.currentlyFocusedInput();
        const box = ref.current?.getNativeScrollRef?.() || ref.current;
        if (!field?.measureInWindow || !box?.measureInWindow) return;
        box.measureInWindow((bx, by, bw, bh) => field.measureInWindow((x, y, w, h) => {
          const over = y + h + space - (by + bh);
          if (y >= by - h && over > 0 && over < bh) ref.current?.scrollTo?.({ y: offset.current + over, animated: true });
        }));
      }, 120);
    });
    return () => { clearTimeout(timer); sub.remove(); };
  }, [space]);
  return { ref, onScroll: (e) => { offset.current = e.nativeEvent.contentOffset.y; }, scrollEventThrottle: 32 };
}

/** False inside a sheet until it is on screen. See useAutoFocus. */
export const OnScreen = createContext(true);

/**
 * Puts the cursor in a field, keyboard included. Android ignores the request
 * from a sheet that is still opening: the cursor blinks and no keyboard comes.
 *
 *   <TextInput {...useAutoFocus(true)} />
 */
export function useAutoFocus(wanted) {
  const ref = useRef(null);
  const onScreen = useContext(OnScreen);
  useEffect(() => {
    if (!android || !wanted || !onScreen) return undefined;
    let came = false; // once it has been up, closing it is the person's choice
    const seen = Keyboard.addListener('keyboardDidShow', () => { came = true; });
    // A slow phone can miss the first one, or two.
    const again = () => {
      if (came || !ref.current?.isFocused() || Keyboard.isVisible()) return;
      ref.current.blur(); ref.current.focus();
    };
    const timers = [setTimeout(() => ref.current?.focus(), 80), setTimeout(again, 700), setTimeout(again, 1600)];
    return () => { timers.forEach(clearTimeout); seen.remove(); };
  }, [wanted, onScreen]);
  return { ref, autoFocus: !android && !!wanted };
}
