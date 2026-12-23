import React, { useState, useEffect } from 'react';
import { Text, TextInput } from 'react-native';
import { c, ff, R } from '../theme/tokens';
import { FormSheet, AmountField, SegmentField, DateField, FieldHint } from '../components/FormSheet';
import { AccountField, CategoryField, useFormSave } from '../components/fields';
import { Input } from '../components';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useRegion } from '../contexts/RegionContext';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useToast } from '../contexts/ToastContext';
import { currencySymbol } from '../lib/format';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { enqueueInsert, isNetworkError } from '../lib/writeQueue';
import { lookupRule, rememberRule } from '../lib/merchantRules';
import { commonCategory } from '../lib/nlparse';
import { parseAmount, amountToInput } from '../lib/amount';
import { DEFAULT_CATEGORIES } from '../lib/categoryLook';
import { todayISO } from '../lib/date';
import { parseTransactionSms } from '../lib/smsParser';
import { bumpRefresh } from '../contexts/RefreshContext';

/**
 * Paste (or share) a bank or mobile-money message, check what was read from it,
 * save. The person brings each message in, so no SMS permission is needed.
 */
export default function ImportMessageSheet({ open, onClose, onSaved, bottomInset = 0, initialText = '' }) {
  const { user } = useAuth();
  const { convert, hasRate } = useFx();
  const { settings } = useSettings();
  const { region } = useRegion();
  const { show } = useToast();
  const { data: acctData } = useAccounts();
  const { data: catData } = useCategories();
  const accounts = (acctData?.accounts || []).filter((a) => a.isActive);

  const [text, setText] = useState('');
  const [read, setRead] = useState(null); // what the message said
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [accountId, setAccountId] = useState(null);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const { saving, error, setError, run } = useFormSave(open);

  const parseFrom = (raw) => {
    const d = parseTransactionSms(raw, { defaultCurrency: region?.currency || settings.currency });
    if (!d) return false;
    setType(d.type); setAmount(amountToInput(d.amount)); setNote(d.note || ''); setCategory(''); setRead(d); setError(null); if (d.date) setDate(d.date);
    const match = accounts.find((a) => a.currency === d.currency);
    if (match) setAccountId(match.id);
    if (d.type === 'expense') lookupRule(user?.id, d.note).then((own) => { const known = own || commonCategory(d.note); if (known && cats.some((x) => x.name === known)) setCategory((cur) => cur || known); });
    return true;
  };

  useEffect(() => {
    if (!open) return;
    setText(initialText); setRead(null); setType('expense'); setAmount(''); setNote(''); setCategory(''); setDate(todayISO());
    if (initialText) parseFrom(initialText);
  }, [open, initialText]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (accounts.length && !accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id); }, [accounts, accountId]);

  const own = type === 'expense' ? catData.expense : catData.income;
  const cats = own.length ? own : type === 'expense' ? DEFAULT_CATEGORIES : [];
  const currency = accounts.find((a) => a.id === accountId)?.currency || settings.currency;
  const mobileMoney = (region?.tags || []).some((t) => t === 'm-pesa' || t === 'mobile-money');
  const example = mobileMoney ? 'a bank or mobile-money message' : 'a bank message';

  const save = async () => {
    if (!read) { if (!parseFrom(text)) setError(`We couldn’t find an amount in that. Paste ${example} that says how much was paid or received.`); return; }
    const value = parseAmount(amount);
    if (value <= 0) { setError('Enter an amount above 0.'); return; }
    let offline = false;
    const ok = await run(async () => {
      const table = type === 'expense' ? 'expenses' : 'incomes';
      const label = category || (type === 'expense' ? 'Uncategorized' : 'Income');
      const row = {
        user_id: user.id, amount: value, category: label, account_id: accountId, note: note.trim() || null, date,
        amount_usd: toUsd(value, currency, { convert, hasRate }), ...(type === 'income' ? { source: label } : {}),
      };
      const { error: e } = await supabase.from(table).insert([row]);
      if (!e) return;
      if (!isNetworkError(e)) throw e;
      await enqueueInsert(user.id, table, [row]); offline = true;
    });
    if (!ok) return;
    if (type === 'expense' && note && category) rememberRule(user.id, note, category);
    if (offline) show('Saved on this phone. It will sync when you’re online.', { icon: 'check' });
    else { bumpRefresh(); if (onSaved) onSaved(); }
    if (onClose) onClose();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="From a message" onSave={save} saving={saving} saveLabel={read ? 'Save' : 'Read message'} error={error} bottomInset={bottomInset} feature="import_message">
      <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), lineHeight: 19 }}>{`Paste ${example} and we fill in the details. Check them before you save.`}</Text>
      <TextInput
        value={text}
        onChangeText={(t) => { setText(t); setRead(null); }}
        multiline
        accessibilityLabel="Message"
        placeholder="Paste the message here"
        placeholderTextColor={c('fgMuted')}
        style={{ minHeight: 88, backgroundColor: c('input'), borderWidth: 1, borderColor: c('border'), borderRadius: R.input, padding: 12, color: c('fg'), fontSize: 15, fontFamily: ff.reg, textAlignVertical: 'top' }}
      />
      {read ? (
        <>
          <SegmentField value={type} onChange={(t) => { setType(t); setCategory(''); }} options={[{ label: 'Money out', value: 'expense' }, { label: 'Money in', value: 'income' }]} />
          <AmountField value={amount} onChange={setAmount} symbol={currencySymbol(currency)} />
          {read.currency !== currency ? <FieldHint error>{`The message is in ${read.currency}, but this account is in ${currency}. Change the account or the amount.`}</FieldHint> : null}
          <Input label="Who or what" value={note} onChange={setNote} />
          {cats.length ? <CategoryField label={type === 'expense' ? 'Category' : 'Where from'} categories={cats} value={category} onChange={setCategory} /> : null}
          {accounts.length > 1 ? <AccountField accounts={accounts} value={accountId} onChange={setAccountId} /> : null}
          <DateField value={date} onChange={setDate} />
        </>
      ) : null}
    </FormSheet>
  );
}
