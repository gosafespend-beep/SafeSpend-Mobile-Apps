import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Alert, View, Text, Pressable, Modal, ScrollView, Platform, TextInput, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { c, ff, num, R, shadow, CLEAR } from '../theme/tokens';
import { Button, Icon } from './index';
import { useSheetDrag } from './useSheetDrag';
import { KeyboardRoom, OnScreen, useAutoFocus, useKeyboardHeight, useClearOfKeyboard } from './KeyboardRoom';
import { FormDirtyContext, useMarkDirty } from './formDirty';
import { useEntitlement } from '../contexts/EntitlementContext';
import { toLocalISODate, parseLocalDate, formatDate } from '../lib/date';

/** One label style for every field, in sheets and out. */
export function FieldLabel({ children }) {
  return <Text style={{ fontSize: 13, fontFamily: ff.med, color: c('fg'), marginBottom: 6 }}>{children}</Text>;
}

/** Small print under a field; red and announced when it is an error. */
export function FieldHint({ children, error }) {
  if (!children) return null;
  return (
    <Text accessibilityLiveRegion={error ? 'polite' : 'none'} style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: error ? c('expense') : c('fgMuted'), marginTop: 6 }}>
      {children}
    </Text>
  );
}

/** Tracks unsaved edits and asks before they are thrown away. */
export function useDiscardGuard(open, onClose, resetKey) {
  const dirty = useRef(false);
  useEffect(() => { if (open) dirty.current = false; }, [open, resetKey]);
  const markDirty = useCallback(() => { dirty.current = true; }, []);
  const isDirty = useCallback(() => dirty.current, []);
  const requestClose = () => {
    if (!dirty.current) { if (onClose) onClose(); return; }
    Alert.alert('Discard this?', 'What you’ve entered hasn’t been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { dirty.current = false; if (onClose) onClose(); } },
    ]);
  };
  return { markDirty, isDirty, requestClose };
}

/**
 * Reusable bottom-sheet modal for create/edit forms. Keyboard-aware, padded
 * for the system bar, with a draggable grabber, title, close button, scrollable
 * body and a sticky primary action.
 *
 * `error` shows above the Save button, so a problem is explained next to the
 * form instead of in a system pop-up that hides it. `footer` sits under Save.
 * Change `resetKey` when the form is emptied without closing (add another).
 */
export function FormSheet({ open, onClose, title, children, onSave, saving, saveLabel = 'Save', saveVariant = 'primary', bottomInset = 0, feature = 'edit', error, footer, resetKey, free = false }) {
  const insets = useSafeAreaInsets();
  const { markDirty, isDirty, requestClose: askToClose } = useDiscardGuard(open, onClose, resetKey);
  // While it saves there is nothing to discard; it closes by itself in a moment.
  const busy = useRef(false);
  busy.current = !!saving;
  const requestClose = useCallback(() => { if (!busy.current) askToClose(); }, [askToClose]);
  const { translateY, panHandlers } = useSheetDrag(requestClose, isDirty);
  const keyboard = useKeyboardHeight();
  const clear = useClearOfKeyboard();
  const [shown, setShown] = useState(false);
  useEffect(() => { if (!open) setShown(false); }, [open]);
  const { canWrite: paid, presentPaywall } = useEntitlement();
  // `free` is for the account itself: password, sign-in, currency. Nobody should
  // have to subscribe to keep their account safe.
  const canWrite = paid || free;

  // Read-only wall: a non-subscriber never sees the create/edit form; opening it
  // bounces straight to the paywall. (Onboarding saves directly, not through
  // this sheet, so first-run setup is unaffected.)
  useEffect(() => {
    if (open && !canWrite) { if (onClose) onClose(); presentPaywall(feature); }
  }, [open, canWrite]); // eslint-disable-line react-hooks/exhaustive-deps
  if (open && !canWrite) return null;

  const handleSave = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (onSave) onSave();
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={requestClose} onShow={() => setShown(true)} statusBarTranslucent navigationBarTranslucent>
      <OnScreen.Provider value={shown}>
      <KeyboardRoom style={{ justifyContent: 'flex-end' }}>
        <Pressable onPress={requestClose} accessibilityRole="button" accessibilityLabel="Close" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
        <Animated.View accessibilityViewIsModal style={{ transform: [{ translateY }], backgroundColor: c('surfaceElevated'), borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 12, paddingHorizontal: 18, paddingBottom: 16 + (keyboard ? 0 : Math.max(bottomInset, insets.bottom)), maxHeight: '90%', ...shadow(3) }}>
          {/* Handle + header are the drag-to-dismiss zone (content scrolls below). */}
          <View {...panHandlers}>
            <View style={{ width: 38, height: 4, borderRadius: 9999, backgroundColor: c('fgMuted'), opacity: 0.4, alignSelf: 'center', marginTop: 4, marginBottom: 8 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <Text accessibilityRole="header" style={{ flex: 1, fontSize: 17, fontFamily: ff.bold, letterSpacing: -0.18, color: c('fg') }}>{title}</Text>
              <Pressable onPress={requestClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c('surfaceSecondary'), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="x" size={18} color={c('fgMuted')} />
              </Pressable>
            </View>
          </View>
          <FormDirtyContext.Provider value={markDirty}>
            {/* The spare 2 keep the right border of a text box, which rounds up a
                pixel on some screens and was cut off by the scroller's edge. */}
            <ScrollView {...clear} style={{ marginHorizontal: -2 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 16, paddingHorizontal: 2 }}>
              {children}
            </ScrollView>
          </FormDirtyContext.Provider>
          {/* Fields fade out above Save instead of being cut through by it. */}
          {onSave ? <LinearGradient pointerEvents="none" colors={[c('surfaceElevated', 0), c('surfaceElevated')]} style={{ height: 20, marginTop: -20 }} /> : null}
          {error ? <View style={{ marginBottom: 10 }}><FieldHint error>{error}</FieldHint></View> : null}
          {onSave ? (
            <Button block size="lg" variant={saveVariant} icon="check" onPress={handleSave} disabled={saving}>
              {saving ? 'Saving…' : saveLabel}
            </Button>
          ) : null}
          {footer}
        </Animated.View>
      </KeyboardRoom>
      </OnScreen.Provider>
    </Modal>
  );
}

/** Labelled amount input. `symbol` is the currency the amount is really in. */
export function AmountField({ value, onChange, label = 'Amount', symbol = '$', autoFocus, hint, error }) {
  const markDirty = useMarkDirty();
  const focus = useAutoFocus(autoFocus);
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 14, minHeight: 52, backgroundColor: c('input'), borderWidth: 1, borderColor: error ? c('expense') : c('border'), borderRadius: R.input }}>
        <Text maxFontSizeMultiplier={1.4} style={[num(500), { fontSize: 22, color: c('fgMuted') }]}>{symbol}</Text>
        <TextInput
          value={value}
          onChangeText={(t) => { markDirty(); onChange(t); }}
          placeholder="0"
          placeholderTextColor={c('fgMuted')}
          keyboardType="decimal-pad"
          {...focus}
          accessibilityLabel={`${label}, ${symbol}`}
          maxFontSizeMultiplier={1.4}
          style={[num(700), { flex: 1, minWidth: 0, fontSize: 22, color: c('fg'), padding: 0, letterSpacing: -0.24 }]}
        />
      </View>
      <FieldHint error={!!error}>{error || hint}</FieldHint>
    </View>
  );
}

/** Horizontal selectable color/icon swatch row. */
export function SwatchPicker({ options, value, onChange, label = 'Colour' }) {
  const markDirty = useMarkDirty();
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o, i) => {
          const active = value === o.value;
          return (
            <Pressable
              key={o.value}
              onPress={() => { markDirty(); onChange(o.value); }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={o.label || (o.icon ? `Icon ${o.icon}` : `${label} ${i + 1}`)}
              style={{ width: 44, height: 44, borderRadius: 13, borderWidth: 2, borderColor: active ? c('fg') : 'transparent', padding: 3 }}
            >
              <View style={{ flex: 1, borderRadius: 8, backgroundColor: o.color, alignItems: 'center', justifyContent: 'center' }}>
                {o.icon ? <Icon name={o.icon} size={18} color="#fff" /> : active ? <Icon name="check" size={16} color="#fff" stroke={3} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Native date field. `value`/`onChange` use ISO 'YYYY-MM-DD' strings.
 * `optional` lets the user clear the date.
 */
export function DateField({ label = 'Date', value, onChange, optional, minimumDate, hint }) {
  const markDirty = useMarkDirty();
  const [show, setShow] = useState(false);
  const date = parseLocalDate(value) || new Date();
  const display = value ? formatDate(value, 'long') : 'Choose a date';
  const set = (v) => { markDirty(); onChange(v); };
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => setShow(true)} accessibilityRole="button" accessibilityLabel={`${label}, ${display}`} accessibilityHint="Opens a calendar" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, backgroundColor: c('input'), borderWidth: 1, borderColor: c('border'), borderRadius: R.input }}>
          <Icon name="calendar" size={16} color={c('fgMuted')} />
          <Text style={{ flex: 1, fontSize: 15, color: value ? c('fg') : c('fgMuted'), fontFamily: ff.reg }}>{display}</Text>
        </Pressable>
        {optional && value ? (
          <Pressable onPress={() => set('')} accessibilityRole="button" accessibilityLabel={`Clear ${label.toLowerCase()}`} style={{ width: 46, minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: c('surfaceSecondary'), borderRadius: R.input }}>
            <Icon name="x" size={16} color={c('fgMuted')} />
          </Pressable>
        ) : null}
      </View>
      {hint ? <FieldHint>{hint}</FieldHint> : null}
      {show ? (
        <DateTimePicker
          value={date}
          mode="date"
          minimumDate={minimumDate}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(event, selected) => {
            setShow(Platform.OS === 'ios');
            if (event.type === 'dismissed') { setShow(false); return; }
            if (selected) set(toLocalISODate(selected));
            if (Platform.OS !== 'ios') setShow(false);
          }}
        />
      ) : null}
    </View>
  );
}

/** Inline segmented choice (e.g. need/want, account type). */
export function SegmentField({ label, options, value, onChange }) {
  const markDirty = useMarkDirty();
  return (
    <View>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, backgroundColor: c('surfaceSecondary'), borderRadius: 12 }}>
        {options.map((o) => {
          const active = value === o.value;
          return (
            <Pressable
              key={o.value}
              onPress={() => { if (!active) markDirty(); onChange(o.value); }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={[{ flexGrow: 1, minHeight: 40, paddingHorizontal: 10, borderRadius: 9, backgroundColor: CLEAR, alignItems: 'center', justifyContent: 'center' }, active && { backgroundColor: c('surface'), ...shadow(1) }]}
            >
              <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 13, fontFamily: ff.semi, color: active ? c('fg') : c('fgMuted') }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Wrapping row of choices, for accounts, categories and quick answers. */
export function ChipField({ label, options, value, onChange, hint }) {
  const markDirty = useMarkDirty();
  return (
    <View>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const active = value === o.value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => { if (!active) markDirty(); onChange(o.value); }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={o.accessibilityLabel || o.label}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 14, borderRadius: 9999, borderWidth: 1.5, borderColor: active ? c('primary') : c('border'), backgroundColor: active ? c('primary', 0.12) : c('surface') }}
            >
              {o.icon ? <Icon name={o.icon} size={15} color={o.color || c('fgMuted')} /> : null}
              <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 13, fontFamily: active ? ff.semi : ff.med, color: c('fg') }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {hint ? <FieldHint>{hint}</FieldHint> : null}
    </View>
  );
}
