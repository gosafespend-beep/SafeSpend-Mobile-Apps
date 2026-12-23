import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, SwatchPicker, DateField, ChipField } from '../components/FormSheet';
import { useFormSave } from '../components/fields';
import { Input } from '../components';
import { hsl, c } from '../theme/tokens';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO } from '../lib/date';
import { parseAmount, amountToInput, round2 } from '../lib/amount';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { useAccounts } from '../hooks/useAccounts';
import { currencySymbol, money } from '../lib/format';
import { COLOR_SWATCHES, GOAL_ICONS } from './palette';
import { bumpRefresh } from '../contexts/RefreshContext';

const NONE = 'none';
const isSetAside = (a) => ['savings', 'investment', 'retirement'].includes(String(a.type).toLowerCase());

export function AddGoalSheet({ open, onClose, onSaved, editing = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { data: acctData } = useAccounts();
  const accounts = (acctData?.accounts || []).filter((a) => a.isActive && !a.credit);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [start, setStart] = useState('');
  const [deadline, setDeadline] = useState('');
  const [keptIn, setKeptIn] = useState(NONE);
  const [color, setColor] = useState(COLOR_SWATCHES[0].value);
  const [icon, setIcon] = useState(GOAL_ICONS[0]);
  const { saving, error, setError, run } = useFormSave(open);
  const isEdit = !!editing;
  const currency = editing?.currency || settings.currency;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setTarget(editing ? amountToInput(editing.nativeTarget) : '');
    setStart('');
    setDeadline(editing?.rawDeadline || '');
    setKeptIn(editing?.linkedAccountId || NONE);
    setColor(editing?.color || COLOR_SWATCHES[0].value);
    setIcon(editing?.icon || GOAL_ICONS[0]);
  }, [open, editing]);

  const save = async () => {
    const targetAmt = parseAmount(target);
    if (!name.trim()) { setError('Give the goal a name.'); return; }
    if (targetAmt <= 0) { setError('Enter how much you want to save.'); return; }
    const saved = isEdit ? editing.nativeCurrent : parseAmount(start);
    const fields = {
      name: name.trim(), target_amount: targetAmt, color, icon, deadline: deadline || null,
      linked_account_id: keptIn === NONE ? null : keptIn, is_completed: saved >= targetAmt,
    };
    const ok = await run(() => mustSucceed(isEdit
      ? supabase.from('savings_goals').update(fields).eq('id', editing.id)
      : supabase.from('savings_goals').insert({ user_id: user.id, ...fields, currency, current_amount: saved, initial_amount: saved })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const kept = accounts.find((a) => a.id === keptIn);
  const icons = GOAL_ICONS.map((i) => ({ value: i, color: i === icon ? hsl(color) : c('swatchIdle'), icon: i }));
  return (
    <FormSheet open={open} onClose={onClose} title={isEdit ? 'Edit goal' : 'New goal'} onSave={save} saving={saving} saveLabel={isEdit ? 'Save changes' : 'Create goal'} error={error} bottomInset={bottomInset}>
      <Input label="Name" placeholder="e.g. Emergency fund" value={name} onChange={setName} />
      <AmountField label="Target" value={target} onChange={setTarget} symbol={currencySymbol(currency)} />
      {!isEdit ? <AmountField label="Already saved (optional)" value={start} onChange={setStart} symbol={currencySymbol(currency)} /> : null}
      <DateField label="Finish by (optional)" value={deadline} onChange={setDeadline} optional minimumDate={isEdit ? undefined : new Date()} />
      {accounts.length ? (
        <ChipField label="Where do you keep this money?" value={keptIn} onChange={setKeptIn}
          options={[{ value: NONE, label: 'Mixed with my spending money' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          hint={kept && isSetAside(kept) ? 'Money in that account is already left out of Safe to Spend.' : 'We take what you’ve saved out of Safe to Spend, so you don’t spend it by accident.'} />
      ) : null}
      <SwatchPicker options={COLOR_SWATCHES} value={color} onChange={setColor} />
      <SwatchPicker label="Icon" options={icons} value={icon} onChange={setIcon} />
    </FormSheet>
  );
}

/** Add to a goal, in the goal's own currency. */
export function ContributionSheet({ open, onClose, onSaved, goal, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { convert } = useFx();
  const { data: acctData } = useAccounts();
  const accounts = (acctData?.accounts || []).filter((a) => a.isActive && !a.credit);
  const home = accounts.find((a) => a.id === goal?.linkedAccountId);
  const sources = accounts.filter((a) => a.id !== home?.id);
  const currency = goal?.currency || settings.currency;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [from, setFrom] = useState(NONE);
  const { saving, error, setError, run } = useFormSave(open);

  useEffect(() => { if (open) { setAmount(''); setNote(''); setFrom(NONE); } }, [open]);

  const save = async () => {
    const amt = parseAmount(amount);
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const date = todayISO();
    const ok = await run(async () => {
      const { data: row } = await mustSucceed(supabase.from('goal_contributions').insert({
        user_id: user.id, goal_id: goal.id, amount: amt, date, note: note.trim() || null,
      }).select('id').single());
      try {
        await mustSucceed(supabase.rpc('atomic_increment_goal_amount', { p_goal_id: goal.id, p_amount: amt }));
      } catch (e) {
        await supabase.from('goal_contributions').delete().eq('id', row.id);
        throw e;
      }
      const src = home && sources.find((a) => a.id === from);
      if (!src) return;
      const { error: moveError } = await supabase.from('transfers').insert({
        user_id: user.id, from_account_id: src.id, to_account_id: home.id, date, note: goal.name,
        amount: round2(convert(amt, currency, src.currency)),
        to_amount: src.currency === home.currency ? null : round2(convert(amt, currency, home.currency)),
      });
      if (moveError) { setAmount(''); setFrom(NONE); bumpRefresh(); throw new Error(`Added to the goal, but the transfer to ${home.name} was not saved. Record it from Accounts.`); }
    });
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const left = Math.max(0, (goal?.nativeTarget || 0) - (goal?.nativeCurrent || 0));
  return (
    <FormSheet open={open} onClose={onClose} title={goal ? `Add to ${goal.name}` : 'Add to goal'} onSave={save} saving={saving} saveLabel="Add to goal" error={error} bottomInset={bottomInset}>
      <AmountField label="Amount" value={amount} onChange={setAmount} symbol={currencySymbol(currency)} autoFocus hint={left > 0 ? `${money(left, { currency })} to go.` : undefined} />
      {home && sources.length ? (
        <ChipField label={`Move it to ${home.name} from`} value={from} onChange={setFrom} options={[{ value: NONE, label: 'Already moved' }, ...sources.map((a) => ({ value: a.id, label: a.name }))]} />
      ) : null}
      <Input label="Note (optional)" placeholder="e.g. Birthday money" value={note} onChange={setNote} />
    </FormSheet>
  );
}
