import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, SegmentField, DateField, FieldHint } from '../components/FormSheet';
import { AccountField, CategoryField, DayOfMonth, OptionCards, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO, parseLocalDate } from '../lib/date';
import { parseAmount, amountToInput } from '../lib/amount';
import { currencySymbol } from '../lib/format';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { bumpRefresh } from '../contexts/RefreshContext';

const FREQS = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'daily', label: 'Daily' },
];

/**
 * Add or edit anything that repeats. There used to be three screens for this
 * (bills, recurring, subscriptions) and nothing said which one to use; the one
 * question that matters is who does the paying.
 *
 * `editing`: { kind: 'bill' | 'rule', source } from useUpcoming.
 * `initial`: starting values for something new, e.g. a detected subscription.
 */
export default function RepeatSheet({ open, onClose, onSaved, editing = null, initial = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { data: acctData } = useAccounts();
  const { data: cats } = useCategories();
  const accounts = acctData?.accounts || [];
  const [type, setType] = useState('expense');
  const [how, setHow] = useState('bill');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(settings.currency);
  const [day, setDay] = useState(1);
  const [need, setNeed] = useState('need');
  const [frequency, setFrequency] = useState('monthly');
  const [accountId, setAccountId] = useState(null);
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(todayISO());
  const { saving, error, setError, run } = useFormSave(open);

  useEffect(() => {
    if (!open) return;
    const s = editing?.source || initial || {};
    setType(s.type || 'expense');
    setHow(editing?.kind || initial?.how || 'bill');
    setName((editing?.kind === 'rule' ? s.description || s.category : s.name) || '');
    setAmount(amountToInput(s.nativeAmount ?? s.amount));
    setCurrency(s.currency || settings.currency);
    setDay(s.dueDay || parseLocalDate(s.date || s.nextDue || todayISO()).getDate());
    setNeed(s.isNeed === false ? 'want' : 'need');
    setFrequency(s.frequency || 'monthly');
    setAccountId(s.accountId || (editing ? null : accounts[0]?.id) || null);
    setCategory(s.category && s.category !== s.description ? s.category : '');
    setDate(s.nextDue || s.date || todayISO());
  }, [open, editing, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && !editing && !accountId && accounts.length) setAccountId(accounts[0].id); }, [open, accounts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const income = type === 'income';
  const isRule = income || how === 'rule';
  const accountCur = accounts.find((a) => a.id === accountId)?.currency || settings.currency;

  const save = async () => {
    const amt = parseAmount(amount);
    const label = name.trim();
    if (!label) { setError('Give it a name.'); return; }
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const ok = await run(async () => {
      if (isRule) {
        const fields = { type, amount: amt, description: label, category: category || label, frequency, account_id: accountId, next_due: date };
        await mustSucceed(editing
          // Editing a paused item must not quietly switch it back on.
          ? supabase.from('recurring_transactions').update(fields).eq('id', editing.source.id)
          : supabase.from('recurring_transactions').insert({ user_id: user.id, ...fields, is_active: true }));
      } else {
        const fields = { name: label, amount: amt, due_day: day, is_need: need === 'need' };
        await mustSucceed(editing
          ? supabase.from('bills').update(fields).eq('id', editing.source.id)
          : supabase.from('bills').insert({ user_id: user.id, ...fields, currency, frequency: 'monthly', is_active: true }));
      }
    });
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const list = income ? cats.income : cats.expense;
  return (
    <FormSheet open={open} onClose={onClose} title={editing ? `Edit ${editing.source.name}` : 'Add something that repeats'} onSave={save} saving={saving} saveLabel={editing ? 'Save changes' : 'Add'} error={error} bottomInset={bottomInset}>
      {editing ? null : <SegmentField options={[{ value: 'expense', label: 'I pay' }, { value: 'income', label: 'I get paid' }]} value={type} onChange={(v) => { setType(v); setCategory(''); }} />}
      <Input label="Name" placeholder={income ? 'e.g. Salary' : 'e.g. Rent, Netflix'} value={name} onChange={setName} />
      <AmountField value={amount} onChange={setAmount} symbol={currencySymbol(isRule ? accountCur : currency)} />
      {!editing && !income ? (
        <OptionCards label="How is it paid?" value={how} onChange={setHow} options={[
          { value: 'bill', label: 'I pay it myself', hint: 'You get a reminder and mark it paid.' },
          { value: 'rule', label: 'It goes out by itself', hint: 'SafeSpend records it for you on the day.' },
        ]} />
      ) : null}
      {isRule ? (
        <>
          <SegmentField label="How often" options={FREQS} value={frequency} onChange={setFrequency} />
          <DateField label="Next date" value={date} onChange={setDate} />
          <AccountField label={income ? 'Paid into' : 'Paid from'} accounts={accounts} value={accountId} onChange={setAccountId} />
          {list.length ? <CategoryField label="Category (optional)" categories={list} value={category} onChange={setCategory} /> : null}
          {date < todayISO() ? <FieldHint>That date has passed, so it will be recorded the next time you open the app.</FieldHint> : null}
        </>
      ) : (
        <>
          <DayOfMonth value={day} onChange={setDay} hint={editing ? `Due every month on day ${day}${day > 28 ? ', or the last day of shorter months' : ''}.` : undefined} />
          <SegmentField label="Need or want" options={[{ value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }]} value={need} onChange={setNeed} />
        </>
      )}
    </FormSheet>
  );
}
