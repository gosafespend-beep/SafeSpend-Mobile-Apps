import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, SegmentField } from '../components/FormSheet';
import { useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { parseAmount, amountToInput } from '../lib/amount';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { currencySymbol } from '../lib/format';
import { ASSET_CATEGORIES, LIABILITY_CATEGORIES } from '../hooks/useNetWorth';
import { bumpRefresh } from '../contexts/RefreshContext';

/** Something owned or owed outside the accounts. `kind` = 'asset' | 'liability'. */
export default function NetWorthSheet({ open, onClose, onSaved, kind = 'asset', editing = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const isAsset = kind === 'asset';
  const table = isAsset ? 'assets' : 'liabilities';
  const categories = isAsset ? ASSET_CATEGORIES : LIABILITY_CATEGORIES;
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [category, setCategory] = useState(categories[0].value);
  const { saving, error, setError, run } = useFormSave(open);
  const currency = editing?.currency || settings.currency;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setValue(editing ? amountToInput(editing.nativeValue) : '');
    setCategory(editing?.category || categories[0].value);
  }, [open, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const val = parseAmount(value);
    if (!name.trim()) { setError('Give it a name.'); return; }
    if (val <= 0) { setError('Enter an amount above 0.'); return; }
    const fields = { name: name.trim(), category, value: val };
    const ok = await run(() => mustSucceed(editing
      ? supabase.from(table).update(fields).eq('id', editing.id)
      : supabase.from(table).insert({ user_id: user.id, ...fields, currency })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  return (
    <FormSheet open={open} onClose={onClose} title={editing ? `Edit ${editing.name}` : isAsset ? 'Add something you own' : 'Add something you owe'} onSave={save} saving={saving} saveLabel={editing ? 'Save changes' : 'Add'} error={error} bottomInset={bottomInset}>
      <Input label="Name" placeholder={isAsset ? 'e.g. Car, land, shares' : 'e.g. Mortgage, car loan'} value={name} onChange={setName} />
      <AmountField label={isAsset ? 'What it’s worth now' : 'What you owe now'} value={value} onChange={setValue} symbol={currencySymbol(currency)} />
      <SegmentField label="Kind" options={categories} value={category} onChange={setCategory} />
    </FormSheet>
  );
}
