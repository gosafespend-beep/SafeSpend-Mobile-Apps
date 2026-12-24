import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, DateField } from '../components/FormSheet';
import { AccountField, CategoryField, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO } from '../lib/date';
import { parseAmount, amountToInput } from '../lib/amount';
import { rememberRule } from '../lib/merchantRules';
import { haptics } from '../lib/haptics';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { currencySymbol } from '../lib/format';
import { rowEdited, editedRow } from '../lib/editedRows';
import { bumpRefresh } from '../contexts/RefreshContext';

export default function TransactionEditSheet({ open, onClose, onSaved, txn, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { convert, hasRate } = useFx();
  const { data: catData } = useCategories();
  const { data: acctData } = useAccounts();
  const accounts = acctData?.accounts || [];
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [accountId, setAccountId] = useState(null);
  const [note, setNote] = useState('');
  const [date, setDate] = useState('');
  const { saving, error, setError, run } = useFormSave(open);
  const isIncome = txn?.type === 'income';

  useEffect(() => {
    if (!open || !txn) return;
    setAmount(amountToInput(txn.amount));
    setCategory(txn.cat || '');
    setAccountId(txn.accountId || null);
    setNote(txn.note || '');
    setDate(txn.date || todayISO());
  }, [open, txn]);

  const currency = accounts.find((a) => a.id === accountId)?.currency || txn?.currency || settings.currency;
  const save = async () => {
    const [prefix, rawId] = String(txn?.id || '').split(/-(.+)/);
    const table = prefix === 'e' ? 'expenses' : 'incomes';
    const amt = parseAmount(amount);
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const patch = { amount: amt, note: note.trim() || null, date, account_id: accountId };
    // The stored USD value belongs to the old amount, so it is worked out again,
    // but only when something it depends on really changed.
    if (amt !== Number(txn.amount) || currency !== txn.currency) patch.amount_usd = toUsd(amt, currency, { convert, hasRate });
    if (table === 'incomes') Object.assign(patch, { source: category || 'Income', category: category || 'Income' });
    else patch.category = category || 'Uncategorized';
    if (!await run(() => mustSucceed(supabase.from(table).update(patch).eq('id', rawId)))) return;
    if (table === 'expenses' && note && category) rememberRule(user?.id, note, category);
    haptics.success();
    rowEdited(editedRow(txn, patch, { categories: catData.expense, currency: accountId ? currency : null }));
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const list = isIncome ? catData.income : catData.expense;
  return (
    <FormSheet open={open} onClose={onClose} title={isIncome ? 'Edit income' : 'Edit expense'} onSave={save} saving={saving} saveLabel="Save changes" error={error} bottomInset={bottomInset}>
      <AmountField label="Amount" value={amount} onChange={setAmount} symbol={currencySymbol(currency)}
        hint={txn?.currency && currency !== txn.currency ? `This account is in ${currency}. Check the amount is right in that currency.` : undefined} />
      {list.length
        ? <CategoryField label={isIncome ? 'Where from' : 'Category'} categories={list} value={category} onChange={setCategory} />
        : <Input label={isIncome ? 'Where from' : 'Category'} placeholder={isIncome ? 'e.g. Salary' : 'e.g. Groceries'} value={category} onChange={setCategory} />}
      {accounts.length ? <AccountField accounts={accounts} value={accountId} onChange={setAccountId} /> : null}
      <DateField label="Date" value={date} onChange={setDate} />
      <Input label="Note (optional)" placeholder="What was it for?" value={note} onChange={setNote} />
    </FormSheet>
  );
}
