import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, DateField } from '../components/FormSheet';
import { CategoryField, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO } from '../lib/date';
import { parseAmount } from '../lib/amount';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { useCategories } from '../hooks/useCategories';
import { toUsd } from '../lib/fx';
import { currencySymbol } from '../lib/format';
import { bumpRefresh } from '../contexts/RefreshContext';

/** Money in or out of one account, recorded as income or spending. */
export default function AccountTxnSheet({ open, onClose, onSaved, account, mode = 'deposit', bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { convert, hasRate } = useFx();
  const { data: cats } = useCategories();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(todayISO());
  const { saving, error, setError, run } = useFormSave(open);
  const isIn = mode === 'deposit';
  const currency = account?.currency || settings.currency;
  const list = isIn ? cats.income : cats.expense;

  useEffect(() => { if (open) { setAmount(''); setNote(''); setCategory(''); setDate(todayISO()); } }, [open]);

  const save = async () => {
    const amt = parseAmount(amount);
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const base = { user_id: user.id, account_id: account.id, amount: amt, note: note.trim() || null, date, amount_usd: toUsd(amt, currency, { convert, hasRate }) };
    const ok = await run(() => mustSucceed(isIn
      ? supabase.from('incomes').insert({ ...base, source: category || 'Deposit', category: category || 'Deposit' })
      : supabase.from('expenses').insert({ ...base, category: category || 'Withdrawal' })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  return (
    <FormSheet open={open} onClose={onClose} title={`${isIn ? 'Money into' : 'Money out of'} ${account?.name || 'account'}`} onSave={save} saving={saving} saveLabel="Save" error={error} bottomInset={bottomInset}>
      <AmountField label="Amount" value={amount} onChange={setAmount} symbol={currencySymbol(currency)} autoFocus />
      {list.length ? <CategoryField label={isIn ? 'Where from (optional)' : 'What for (optional)'} categories={list} value={category} onChange={setCategory} /> : null}
      <DateField label="Date" value={date} onChange={setDate} />
      <Input label="Note (optional)" placeholder="What was it for?" value={note} onChange={setNote} />
    </FormSheet>
  );
}
