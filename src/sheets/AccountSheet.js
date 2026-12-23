import React, { useState, useEffect, useMemo } from 'react';
import { Alert, View } from 'react-native';
import { FormSheet, AmountField, SegmentField, ChipField, SwatchPicker } from '../components/FormSheet';
import { useFormSave } from '../components/fields';
import { Input, LinkButton } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { parseAmount, amountToInput, round2 } from '../lib/amount';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { currencySymbol, SUPPORTED_CURRENCIES } from '../lib/format';
import { COLOR_SWATCHES, ACCOUNT_TYPES } from './palette';
import { bumpRefresh } from '../contexts/RefreshContext';

/**
 * Add or edit an account. The amount is always what it holds NOW: editing used
 * to show the starting balance from before anything was recorded, so correcting
 * an account meant doing the sums yourself.
 */
export default function AccountSheet({ open, onClose, onSaved, editing = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [balance, setBalance] = useState('');
  const [overdrawn, setOverdrawn] = useState(false);
  const [color, setColor] = useState(COLOR_SWATCHES[2].value);
  const [currency, setCurrency] = useState(settings.currency);
  const { saving, error, setError, run } = useFormSave(open);
  const isEdit = !!editing;
  const credit = type === 'credit';

  // Display currency first, then the rest; most people keep the default.
  const currencyOptions = useMemo(() => {
    const own = [settings.currency, editing?.currency].filter(Boolean);
    return [...SUPPORTED_CURRENCIES].sort((a, b) => own.includes(b.code) - own.includes(a.code)).map((x) => ({ value: x.code, label: `${x.symbol} ${x.code}`, accessibilityLabel: x.name }));
  }, [settings.currency, editing?.currency]);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setType(String(editing?.type || 'bank').toLowerCase());
    setBalance(editing ? amountToInput(Math.abs(editing.balance)) : '');
    setOverdrawn(!!editing && !editing.credit && editing.balance < 0);
    setColor(editing?.color || COLOR_SWATCHES[2].value);
    setCurrency(editing?.currency || settings.currency);
  }, [open, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async () => {
    const typed = parseAmount(balance, { allowNegative: true });
    const now = !credit && overdrawn ? -Math.abs(typed) : typed;
    let initial = now;
    if (isEdit) {
      // Keep what has been recorded since, and move only the starting point.
      const recorded = (editing.balance - editing.initialBalance) * (credit === !!editing.credit ? 1 : -1);
      initial = round2(now - recorded);
    }
    const fields = { name: name.trim(), type, initial_balance: initial, color, currency };
    const ok = await run(() => mustSucceed(isEdit
      ? supabase.from('accounts').update(fields).eq('id', editing.id)
      : supabase.from('accounts').insert({ user_id: user.id, ...fields, is_active: true })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const save = () => {
    if (!name.trim()) { setError('Give the account a name.'); return; }
    if (isEdit && editing.currency !== currency) {
      Alert.alert('Change this account’s currency?', `Everything recorded here will be read as ${currency} instead of ${editing.currency}. The amounts are not converted.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change', style: 'destructive', onPress: commit },
      ]);
      return;
    }
    commit();
  };

  // An account made on the web can have a type this list does not offer.
  const types = ACCOUNT_TYPES.some((t) => t.value === type) ? ACCOUNT_TYPES : [...ACCOUNT_TYPES, { value: type, label: type[0].toUpperCase() + type.slice(1) }];
  const hint = credit
    ? 'What you owe on the card now. Buying with it raises this, paying it off lowers it.'
    : ['savings', 'investment', 'retirement'].includes(type)
      ? 'Counts toward your net worth, but not Safe to Spend.'
      : isEdit ? 'Change this if it doesn’t match your real balance.' : undefined;

  return (
    <FormSheet open={open} onClose={onClose} title={isEdit ? 'Edit account' : 'Add account'} onSave={save} saving={saving} saveLabel={isEdit ? 'Save changes' : 'Add account'} error={error} bottomInset={bottomInset}>
      <Input label="Account name" placeholder="e.g. Everyday account" value={name} onChange={setName} />
      <SegmentField label="Type" options={types} value={type} onChange={setType} />
      <AmountField label={credit ? 'You owe now' : 'Balance now'} value={balance} onChange={setBalance} symbol={currencySymbol(currency)} hint={hint} />
      {type === 'bank' || overdrawn ? (
        <SegmentField options={[{ value: false, label: 'In credit' }, { value: true, label: 'Overdrawn' }]} value={overdrawn} onChange={setOverdrawn} />
      ) : null}
      <ChipField label="Currency" options={currencyOptions.slice(0, 6)} value={currency} onChange={setCurrency} />
      {currencyOptions.length > 6 ? <MoreCurrencies options={currencyOptions.slice(6)} value={currency} onChange={setCurrency} /> : null}
      <SwatchPicker options={COLOR_SWATCHES} value={color} onChange={setColor} />
    </FormSheet>
  );
}

function MoreCurrencies({ options, value, onChange }) {
  const [open, setOpen] = useState(options.some((o) => o.value === value));
  if (open) return <ChipField options={options} value={value} onChange={onChange} />;
  return <View style={{ alignSelf: 'flex-start' }}><LinkButton icon="chevronDown" onPress={() => setOpen(true)}>More currencies</LinkButton></View>;
}
