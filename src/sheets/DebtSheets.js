import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, DateField, ChipField, SegmentField } from '../components/FormSheet';
import { DayOfMonth, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO } from '../lib/date';
import { parseAmount, parseRate, amountToInput, round2 } from '../lib/amount';
import { payoff, durationLabel } from '../lib/payoff';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../hooks/useAccounts';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { currencySymbol, money } from '../lib/format';
import { COLOR_SWATCHES } from './palette';
import { bumpRefresh } from '../contexts/RefreshContext';

export function AddDebtSheet({ open, onClose, onSaved, editing = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  // A debt keeps its own currency; a new one uses the display currency.
  const currency = editing?.currency || settings.currency;
  const sym = currencySymbol(currency);
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [apr, setApr] = useState('');
  const [min, setMin] = useState('');
  const [hasDay, setHasDay] = useState(false);
  const [day, setDay] = useState(1);
  const { saving, error, setError, run } = useFormSave(open);
  const isEdit = !!editing;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setBalance(editing ? amountToInput(editing.nativeCurrent) : '');
    setApr(editing?.apr ? String(editing.apr) : '');
    setMin(editing?.nativeMin ? amountToInput(editing.nativeMin) : '');
    setHasDay(!!editing?.dueDay);
    setDay(editing?.dueDay || 1);
  }, [open, editing]);

  const plan = payoff(parseAmount(balance), parseRate(apr), parseAmount(min));
  const save = async () => {
    const bal = parseAmount(balance);
    const rate = parseRate(apr);
    if (!name.trim()) { setError('Give the debt a name.'); return; }
    // Editing down to zero is how a debt gets marked as cleared.
    if (bal <= 0 && !isEdit) { setError('Enter what you owe now.'); return; }
    if (rate > 1000) { setError('That interest rate looks too high. Check it is a yearly percentage.'); return; }
    const fields = { name: name.trim(), current_balance: bal, interest_rate: rate, minimum_payment: parseAmount(min), due_day: hasDay ? day : null };
    const ok = await run(() => mustSucceed(isEdit
      ? supabase.from('debts').update({ ...fields, starting_balance: Math.max(editing.nativeStarting, bal) }).eq('id', editing.id)
      : supabase.from('debts').insert({ user_id: user.id, ...fields, currency, starting_balance: bal, color: COLOR_SWATCHES[6].value, is_active: true })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const planText = plan?.never ? 'This payment doesn’t cover the interest, so the debt would keep growing.' : plan?.months ? `Cleared in about ${durationLabel(plan.months)} at this rate.` : undefined;
  return (
    <FormSheet open={open} onClose={onClose} title={isEdit ? 'Edit debt' : 'Add debt'} onSave={save} saving={saving} saveLabel={isEdit ? 'Save changes' : 'Add debt'} error={error} bottomInset={bottomInset}>
      <Input label="Name" placeholder="e.g. Car loan" value={name} onChange={setName} />
      <AmountField label="You owe now" value={balance} onChange={setBalance} symbol={sym} />
      <Input label="Yearly interest rate, % (optional)" placeholder="e.g. 19.9" value={apr} onChange={setApr} keyboardType="decimal-pad" hint="Often called APR on your statement." />
      <AmountField label="Monthly payment" value={min} onChange={setMin} symbol={sym} hint={planText} />
      <SegmentField label="Payment day" options={[{ value: false, label: 'Not set' }, { value: true, label: 'Same day each month' }]} value={hasDay} onChange={setHasDay} />
      {hasDay ? <DayOfMonth value={day} onChange={setDay} /> : null}
    </FormSheet>
  );
}

const NOT_RECORDED = 'none';

/**
 * Record a payment, in the debt's own currency. Choosing an account also moves
 * the money: to the card itself when the debt is a card we track, because what
 * was bought on it is already counted as spending; otherwise as an expense.
 */
export function PaymentSheet({ open, onClose, onSaved, debt, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { data: acctData } = useAccounts();
  const { convert, hasRate } = useFx();
  const accounts = (acctData?.accounts || []).filter((a) => a.isActive && !a.credit);
  const card = (acctData?.accounts || []).find((a) => a.id === debt?.linkedCardId);
  const currency = debt?.currency || settings.currency;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [payFrom, setPayFrom] = useState(NOT_RECORDED);
  const { saving, error, setError, run } = useFormSave(open);

  useEffect(() => {
    if (open) { setPayFrom(NOT_RECORDED); setAmount(debt?.nativeMin ? amountToInput(Math.min(debt.nativeMin, debt.nativeCurrent)) : ''); setNote(''); setDate(todayISO()); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const amt = parseAmount(amount);
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const ok = await run(async () => {
      const { data: row } = await mustSucceed(supabase.from('debt_payments').insert({
        user_id: user.id, debt_id: debt.id, amount: amt, date, note: note.trim() || null,
      }).select('id').single());
      try {
        await mustSucceed(supabase.rpc('atomic_decrement_debt_balance', { p_debt_id: debt.id, p_amount: amt }));
      } catch (e) {
        await supabase.from('debt_payments').delete().eq('id', row.id);
        throw e;
      }
      if (payFrom === NOT_RECORDED) return;
      const cur = accounts.find((a) => a.id === payFrom)?.currency || settings.currency;
      const out = round2(convert(amt, currency, cur));
      const { error: moveError } = card
        ? await supabase.from('transfers').insert({ user_id: user.id, from_account_id: payFrom, to_account_id: card.id, amount: out, to_amount: card.currency === cur ? null : round2(convert(amt, currency, card.currency)), date, note: `Payment: ${debt.name}` })
        : await supabase.from('expenses').insert({ user_id: user.id, amount: out, category: 'Debt payment', account_id: payFrom, note: debt.name, date, amount_usd: toUsd(out, cur, { convert, hasRate }) });
      // The debt itself is right by now; saving again would pay it twice.
      if (moveError) { setPayFrom(NOT_RECORDED); setAmount(''); bumpRefresh(); throw new Error('The payment is saved, but the money was not taken from your account. Add that as an expense yourself.'); }
    });
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  const owed = money(debt?.nativeCurrent || 0, { currency });
  // Paying from an account in another currency: say how much of it goes.
  const payer = accounts.find((a) => a.id === payFrom);
  const leaves = payer && payer.currency !== currency && parseAmount(amount) > 0
    ? `About ${money(round2(convert(parseAmount(amount), currency, payer.currency)), { currency: payer.currency })} leaves ${payer.name}. ` : '';
  return (
    <FormSheet open={open} onClose={onClose} title={debt ? `Pay ${debt.name}` : 'Record a payment'} onSave={save} saving={saving} saveLabel="Record payment" error={error} bottomInset={bottomInset}>
      <AmountField label="Amount" value={amount} onChange={setAmount} symbol={currencySymbol(currency)} hint={`You owe ${owed}.`} />
      {accounts.length ? (
        <ChipField label="Take it from" value={payFrom} onChange={setPayFrom}
          options={[{ value: NOT_RECORDED, label: 'Don’t change an account' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          hint={payFrom === NOT_RECORDED ? 'Choose an account if this payment isn’t in your log yet.' : `${leaves}${card ? `Recorded as a transfer to ${card.name}.` : 'Recorded as spending under “Debt payment”.'}`} />
      ) : null}
      <DateField label="Date" value={date} onChange={setDate} />
      <Input label="Note (optional)" placeholder="e.g. Extra payment" value={note} onChange={setNote} />
    </FormSheet>
  );
}
