import React, { useState, useEffect } from 'react';
import { FormSheet, AmountField, DateField } from '../components/FormSheet';
import { AccountField, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { todayISO } from '../lib/date';
import { parseAmount, amountToInput, round2 } from '../lib/amount';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { currencySymbol, money } from '../lib/format';
import { bumpRefresh } from '../contexts/RefreshContext';

export default function TransferSheet({ open, onClose, onSaved, accounts = [], from: startFrom, to: startTo, bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [amount, setAmount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [toTouched, setToTouched] = useState(false);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const { saving, error, setError, run } = useFormSave(open);

  const toAcc = accounts.find((a) => a.id === to);
  const fromCur = accounts.find((a) => a.id === from)?.currency || settings.currency;
  const toCur = toAcc?.currency || settings.currency;
  const crossCurrency = fromCur !== toCur;

  useEffect(() => {
    if (!open) return;
    const first = startFrom || accounts.find((a) => a.id !== startTo && !a.credit)?.id || accounts[0]?.id || null;
    setFrom(first);
    setTo(startTo || accounts.find((a) => a.id !== first)?.id || null);
    setAmount(''); setToAmount(''); setToTouched(false); setNote(''); setDate(todayISO());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefill the received amount from the exchange rate until it is edited.
  useEffect(() => {
    if (!crossCurrency || toTouched) return;
    const amt = parseAmount(amount);
    setToAmount(amt ? amountToInput(convert(amt, fromCur, toCur)) : '');
  }, [amount, fromCur, toCur, crossCurrency, toTouched, convert]);

  const save = async () => {
    const amt = parseAmount(amount);
    if (!from || !to || from === to) { setError('Choose two different accounts.'); return; }
    if (amt <= 0) { setError('Enter an amount above 0.'); return; }
    const toAmt = crossCurrency ? parseAmount(toAmount) || round2(convert(amt, fromCur, toCur)) : null;
    if (crossCurrency && toAmt <= 0) { setError('Enter how much arrives in the other account.'); return; }
    const ok = await run(() => mustSucceed(supabase.from('transfers').insert({
      user_id: user.id, from_account_id: from, to_account_id: to, amount: amt, to_amount: toAmt, date, note: note.trim() || null,
    })));
    if (!ok) return;
    bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose();
  };

  // A rate under 1 rounds to "0.01" at two decimals, so quote whichever way
  // round keeps its precision.
  const [a, b] = convert(1, fromCur, toCur) >= 1 ? [fromCur, toCur] : [toCur, fromCur];
  return (
    <FormSheet open={open} onClose={onClose} title="Move money" onSave={save} saving={saving} saveLabel="Save transfer" error={error} bottomInset={bottomInset}>
      <AccountField label="From" accounts={accounts} value={from} onChange={(id) => { setFrom(id); if (id === to) setTo(accounts.find((x) => x.id !== id)?.id || null); }} />
      <AccountField label="To" accounts={accounts} value={to} onChange={setTo} exclude={from} hint={toAcc?.credit ? 'This pays down what you owe on the card.' : undefined} />
      <AmountField label={crossCurrency ? `Amount sent (${fromCur})` : 'Amount'} value={amount} onChange={setAmount} symbol={currencySymbol(fromCur)} />
      {crossCurrency ? (
        <AmountField label={`Amount received (${toCur})`} value={toAmount} onChange={(v) => { setToTouched(true); setToAmount(v); }} symbol={currencySymbol(toCur)}
          hint={`Worked out at ${money(1, { currency: a, cents: false, reveal: true })} = ${money(convert(1, a, b), { currency: b, cents: true, reveal: true })}. Change it if your bank used another rate.`} />
      ) : null}
      <DateField label="Date" value={date} onChange={setDate} />
      <Input label="Note (optional)" placeholder="e.g. To savings" value={note} onChange={setNote} />
    </FormSheet>
  );
}
