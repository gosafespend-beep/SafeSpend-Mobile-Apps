import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff, num, hsl } from '../theme/tokens';
import { FieldLabel, FieldHint, ChipField } from './FormSheet';
import { LinkButton } from './index';
import { useMarkDirty } from './formDirty';
import { haptics } from '../lib/haptics';
import { formatDate } from '../lib/date';
import { firstDueDate } from '../lib/billSchedule';
import { plainError } from '../lib/query';

/**
 * Saving a form: one place for the busy flag, the double-tap guard and the
 * message when it fails. `run(fn)` resolves to true when `fn` finished.
 * Throw a plain Error with a sentence in it to refuse the form.
 */
export function useFormSave(open) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const busy = useRef(false);
  useEffect(() => { if (open) { setError(null); setSaving(false); busy.current = false; } }, [open]);
  const run = async (fn) => {
    if (busy.current) return false;
    busy.current = true; setSaving(true); setError(null);
    try { await fn(); return true; } catch (e) {
      setError(plainError(e, { offline: 'No connection, so nothing was saved. Try again when you’re online.', other: 'That didn’t save. It’s a problem on our side, so please try again in a moment.' }));
      return false;
    } finally { busy.current = false; setSaving(false); }
  };
  return { saving, error, setError, run };
}

/** Which account. The currency is shown whenever the accounts differ. */
export function AccountField({ label = 'Account', accounts, value, onChange, exclude, hint }) {
  const mixed = new Set(accounts.map((a) => a.currency)).size > 1;
  const options = accounts.filter((a) => a.id !== exclude).map((a) => ({ value: a.id, label: mixed ? `${a.name} · ${a.currency}` : a.name }));
  return options.length ? <ChipField label={label} options={options} value={value} onChange={onChange} hint={hint} /> : null;
}

/** Category chips: the most used first, the rest behind "Show all". */
export function CategoryField({ label = 'Category', categories, value, onChange, hint, limit = 8 }) {
  const [all, setAll] = useState(false);
  const sorted = [...categories].sort((a, b) => (b.count || 0) - (a.count || 0));
  let shown = all ? sorted : sorted.slice(0, limit);
  const chosen = sorted.find((x) => x.name === value);
  if (chosen && !shown.includes(chosen)) shown = [...shown.slice(0, -1), chosen];
  // A category that was since deleted is still what the entry says.
  const extra = value && !chosen ? [{ name: value, icon: 'tag', color: '220 14% 50%' }] : [];
  return (
    <View>
      <ChipField label={label} hint={hint} value={value} onChange={onChange} options={[...extra, ...shown].map((x) => ({ value: x.name, label: x.name, icon: x.icon, color: hsl(x.color) }))} />
      {sorted.length > limit ? (
        <View style={{ alignSelf: 'flex-start', marginTop: 12 }}>
          <LinkButton onPress={() => setAll(!all)} icon={all ? 'chevronUp' : 'chevronDown'}>{all ? 'Show fewer' : `Show all ${sorted.length}`}</LinkButton>
        </View>
      ) : null}
    </View>
  );
}

/** Day of the month as a grid, because "31" typed into a box explains nothing. */
export function DayOfMonth({ value, onChange, label = 'Due on', hint }) {
  const markDirty = useMarkDirty();
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
          const selected = value === day;
          return (
            <Pressable key={day} onPress={() => { haptics.tap(); markDirty(); onChange(day); }} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`Day ${day}`}
              style={{ width: `${100 / 7}%`, height: 44, padding: 2 }}>
              <View style={{ flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? c('primary') : c('surfaceSecondary') }}>
                <Text maxFontSizeMultiplier={1.2} style={[num(selected ? 700 : 500), { fontSize: 13, color: selected ? c('onPrimary') : c('fg') }]}>{day}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <FieldHint>{hint || `First one: ${formatDate(firstDueDate(value), 'long')}${value > 28 ? '. Shorter months use their last day.' : ''}`}</FieldHint>
    </View>
  );
}

/** Two or three choices that need a sentence each. */
export function OptionCards({ label, options, value, onChange }) {
  const markDirty = useMarkDirty();
  return (
    <View>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {options.map((o) => {
          const active = value === o.value;
          return (
            <Pressable key={o.value} onPress={() => { if (!active) { haptics.tap(); markDirty(); } onChange(o.value); }} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={`${o.label}. ${o.hint}`}
              style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: active ? c('primary') : c('border'), backgroundColor: active ? c('primary', 0.08) : c('surface') }}>
              <View style={{ width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 2, borderColor: active ? c('primary') : c('fgMuted'), alignItems: 'center', justifyContent: 'center' }}>
                {active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c('primary') }} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{o.label}</Text>
                <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{o.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
