import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, Keyboard } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { c, ff, num, R } from '../theme/tokens';
import { Input, Button, Icon, Toggle, LinkButton } from '../components';
import { FormSheet, AmountField, DateField, SegmentField, FieldHint, FieldLabel } from '../components/FormSheet';
import { AccountField, CategoryField, useFormSave } from '../components/fields';
import { useMarkDirty } from '../components/formDirty';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useRegion } from '../contexts/RegionContext';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { useCategories } from '../hooks/useCategories';
import { useAccounts } from '../hooks/useAccounts';
import { currencySymbol, money } from '../lib/format';
import { formatDate, todayISO } from '../lib/date';
import { parseAmount, amountToInput, round2 } from '../lib/amount';
import { DEFAULT_CATEGORIES } from '../lib/categoryLook';
import { supabase } from '../lib/supabase';
import { parseReceipt, uploadReceipt } from '../lib/dataManagement';
import { receiptMoney, receiptNote } from '../lib/receiptMoney';
import { rememberRule, lookupRule } from '../lib/merchantRules';
import { parseNaturalLanguage, commonCategory } from '../lib/nlparse';
import { addStandardCategories } from '../lib/onboardingSeed';
import { advanceDate } from '../lib/recurring';
import { enqueueInsert, isNetworkError } from '../lib/writeQueue';
import { haptics } from '../lib/haptics';
import { shouldFly } from '../lib/flight';
import { useToast } from '../contexts/ToastContext';
import ImportWizard from '../sheets/ImportWizard';

const DEFAULT_INCOME = [
  { name: 'Salary', icon: 'banknote', color: '158 64% 45%' },
  { name: 'Side work', icon: 'briefcase', color: '168 76% 42%' },
  { name: 'Gift', icon: 'gift', color: '262 52% 56%' },
  { name: 'Refund', icon: 'repeat', color: '200 70% 50%' },
  { name: 'Other', icon: 'tag', color: '220 14% 50%' },
];

/**
 * Record money in or out. The amount comes first and has the keyboard; nothing
 * is preselected that would quietly be wrong; Save is always in view. The
 * faster ways (scan, one line of text, a file) sit under the amount.
 */
export default function AddSheet({ open, onClose, onSaved, bottomInset = 0, initialMode }) {
  const { show: showToast } = useToast();
  const { user } = useAuth();
  const { country } = useRegion();
  const { settings } = useSettings();
  const { convert, hasRate } = useFx();
  const { data: catData } = useCategories();
  const { data: acctData } = useAccounts();
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [guessed, setGuessed] = useState(false); // category filled in from the note
  const [accountId, setAccountId] = useState(null);
  const [picked, setPicked] = useState(false); // the person chose the account themselves
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [recurring, setRecurring] = useState(false);
  const [panel, setPanel] = useState(null); // null | 'scan' | 'text'
  const [quick, setQuick] = useState('');
  const [quickError, setQuickError] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [scan, setScan] = useState({ busy: false, error: null, filled: false });
  const [splits, setSplits] = useState(null); // null | [{ category, amount }]
  const [ai, setAi] = useState({ busy: false, error: null });
  const [round, setRound] = useState(0); // bumps when the form is emptied for another entry
  const { saving, error, setError, run } = useFormSave(open);

  const accounts = (acctData?.accounts || []).filter((a) => a.isActive);
  const currency = accounts.find((a) => a.id === accountId)?.currency || settings.currency;
  const sym = currencySymbol(currency);
  const live = useRef({}); // reading a photo takes seconds; the account can change meanwhile
  live.current = { accounts, accountId, picked };
  const cats = useMemo(() => {
    const own = type === 'expense' ? catData.expense : catData.income;
    return own.length ? own : type === 'expense' ? DEFAULT_CATEGORIES : DEFAULT_INCOME;
  }, [type, catData]);

  const clearEntry = () => {
    setAmount(''); setNote(''); setQuick(''); setQuickError(null); setRecurring(false); setReceipt(null);
    setScan({ busy: false, error: null, filled: false }); setSplits(null); setAi({ busy: false, error: null }); setPanel(null);
  };
  useEffect(() => {
    if (!open) return;
    clearEntry(); setType('expense'); setCategory(''); setGuessed(false); setPicked(false); setDate(todayISO());
    if (initialMode === 'scan') setPanel('scan');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (accounts.length && !accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id); }, [accounts, accountId]);

  // With one category there is nothing to choose.
  const only = cats.length === 1 ? cats[0].name : '';
  useEffect(() => { if (open && only && !category) setCategory(only); }, [open, only, category]);

  const changeType = (t) => { setType(t); setCategory(''); setGuessed(false); if (t === 'income') setSplits(null); };
  const pickCategory = (name) => { setCategory(name); setGuessed(false); setAi({ busy: false, error: null }); };

  // A merchant recorded before brings its category along, unless one was chosen.
  useEffect(() => {
    if (!open || type !== 'expense' || note.trim().length < 2 || (category && !guessed)) return undefined;
    let live = true;
    const t = setTimeout(async () => {
      const known = (await lookupRule(user?.id, note)) || commonCategory(note);
      if (!live) return;
      if (known && cats.some((x) => x.name === known)) { setCategory(known); setGuessed(true); }
      else if (guessed) { setCategory(''); setGuessed(false); }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [note, open, type]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyQuick = () => {
    const parsed = parseNaturalLanguage(quick);
    if (!parsed) { setQuickError('Include an amount, for example “coffee 4.50 yesterday”.'); return; }
    if (parsed.type !== type) changeType(parsed.type);
    setAmount(amountToInput(parsed.amount));
    setNote(parsed.note || '');
    if (parsed.date) setDate(parsed.date);
    setQuick(''); setQuickError(null); setPanel(null);
  };

  const suggestCategory = async () => {
    if (ai.busy) return;
    setAi({ busy: true, error: null });
    const payload = cats.map((x) => ({ id: x.id || x.name, name: x.name, isNeed: !!(x.isNeed ?? x.is_need) }));
    const { data, error: e } = await supabase.functions
      .invoke('ai-categorize', { body: { description: note, categories: payload, transactionType: type, country, currency: settings.currency } })
      .catch((err) => ({ data: null, error: err }));
    const top = data?.suggestions?.[0]?.categoryName;
    if (!e && top && cats.some((x) => x.name === top)) { setCategory(top); setGuessed(true); setAi({ busy: false, error: null }); }
    else setAi({ busy: false, error: isNetworkError(e) ? 'No connection. Choose one yourself.' : 'No suggestion this time. Choose one yourself.' });
  };

  // Put what the receipt says into the form, in the currency of its account.
  const fillFromReceipt = (read, at) => {
    const r = receiptMoney({ ...read, ...at, base: settings.currency, convert, hasRate });
    const text = r.amount ? amountToInput(r.amount) : '';
    setAmount(text);
    if (r.accountId !== at.accountId) setAccountId(r.accountId);
    setScan({ busy: false, error: null, filled: true, read, text, note: receiptNote(r, read, (n, code) => money(n, { currency: code, cents: true, reveal: true })) });
  };
  const pickAccount = (id) => {
    setAccountId(id); setPicked(true);
    // Work the receipt out again for the new account, unless they typed over it.
    if (scan.read && scan.text === amount) fillFromReceipt(scan.read, { accounts, accountId: id, picked: true });
  };

  const readReceipt = async (fromCamera) => {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setScan({ busy: false, filled: false, error: fromCamera ? 'SafeSpend needs the camera for this. You can allow it in your phone’s settings.' : 'SafeSpend needs your photos for this. You can allow it in your phone’s settings.' }); return; }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: true });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    setScan({ busy: true, error: null, filled: false });
    try {
      const parsed = await parseReceipt({ imageBase64: asset.base64, mimeType: 'image/jpeg', categories: cats.map((x) => ({ name: x.name })), currency, country });
      setType(parsed.type === 'income' ? 'income' : 'expense');
      fillFromReceipt({ amount: parsed.amount, currency: parsed.currency || null }, live.current);
      Keyboard.dismiss(); // it would cover the line saying what was filled in
      if (/^\d{4}-\d{2}-\d{2}$/.test(parsed.date || '')) setDate(parsed.date);
      setNote(parsed.merchant || '');
      if (cats.some((x) => x.name === parsed.categoryName)) { setCategory(parsed.categoryName); setGuessed(true); }
      setReceipt(asset); setPanel(null);
    } catch (e) {
      // Keep the photo: a receipt that could not be read is still worth attaching.
      setReceipt(asset);
      setScan({ busy: false, filled: false, error: isNetworkError(e) ? 'No connection, so the receipt could not be read. It is attached; type the amount yourself.' : 'We couldn’t read that receipt. It is attached; type the amount yourself.' });
    }
  };

  const value = parseAmount(amount);
  const splitLeft = splits ? round2(value - splits.reduce((s, r) => s + parseAmount(r.amount), 0)) : 0;
  const splitDone = splitLeft === 0 && !!splits?.every((s) => parseAmount(s.amount) > 0);
  // With two parts, what one does not take is the other's.
  const setSplit = (i, patch) => setSplits(splits.map((s, j) => {
    if (j === i) return { ...s, ...patch };
    if (splits.length !== 2 || patch.amount === undefined || !(value > 0)) return s;
    const rest = round2(value - parseAmount(patch.amount));
    return { ...s, amount: rest > 0 && rest < value ? amountToInput(rest) : '' };
  }));

  const save = async (another) => {
    if (value <= 0) { setError('Enter an amount above 0.'); return; }
    if (splits) {
      if (splits.some((s) => !s.category || parseAmount(s.amount) <= 0)) { setError('Give every part a category and an amount.'); return; }
      if (Math.abs(splitLeft) > 0.004) { setError(splitLeft > 0 ? `${sym}${amountToInput(splitLeft)} is not in any category yet.` : `The parts add up to ${sym}${amountToInput(-splitLeft)} too much.`); return; }
    } else if (!category) { setError(type === 'expense' ? 'Choose a category.' : 'Choose where it came from.'); return; }

    let offline = false;
    let repeatFailed = false;
    const ok = await run(async () => {
      let receiptUrl = null;
      if (receipt) receiptUrl = await uploadReceipt(user.id, receipt).catch(() => null);
      const row = (amt, cat) => ({
        user_id: user.id, amount: amt, category: cat, account_id: accountId, note: note.trim() || null, date,
        amount_usd: toUsd(amt, currency, { convert, hasRate }),
        ...(type === 'income' ? { source: cat } : {}),
        ...(receiptUrl ? { receipt_url: receiptUrl } : {}),
      });
      const insert = async (table, rows) => {
        const { error: e } = offline ? { error: new Error('Network request failed') } : await supabase.from(table).insert(rows);
        if (!e) return;
        if (!isNetworkError(e)) throw e;
        await enqueueInsert(user.id, table, rows); // kept on the phone until there is a connection
        offline = true;
      };
      await insert(type === 'expense' ? 'expenses' : 'incomes', splits ? splits.map((s) => row(parseAmount(s.amount), s.category)) : [row(value, category)]);
      if (recurring) {
        await insert('recurring_transactions', [{
          user_id: user.id, type, amount: value, description: note.trim() || category || 'Repeating item', category: category || splits?.[0]?.category || null,
          account_id: accountId, frequency: 'monthly', next_due: advanceDate(date, 'monthly'), is_active: true,
        }]).catch(() => { repeatFailed = true; }); // the entry itself is saved; failing here would invite saving it twice
      }
    });
    if (!ok) return;
    if (!splits && type === 'expense' && note.trim() && category) rememberRule(user.id, note, category);
    // Using a standard category is a good moment to give them the real list.
    if (!offline && type === 'expense' && !catData.expense.length) addStandardCategories(supabase, user.id).catch(() => {});
    if (offline) showToast('Saved on this phone. It will sync when you’re online.', { icon: 'check' });
    else {
      haptics.success();
      if (onSaved) onSaved({ text: `${type === 'income' ? '+' : '-'}${money(value, { currency })}`, income: type === 'income', flies: shouldFly({ accountId, date, today: todayISO(), another }) });
    }
    if (repeatFailed) showToast('Saved, but the monthly repeat wasn’t. Add it from Upcoming.', { icon: 'alertTriangle' });
    if (another) { clearEntry(); setCategory(''); setGuessed(false); setRound((n) => n + 1); }
    else if (onClose) onClose();
  };

  return (
    <FormSheet open={open} onClose={onClose} title={type === 'expense' ? 'Add expense' : 'Add income'} onSave={() => save(false)} saving={saving} saveLabel="Save" error={error}
      feature={initialMode === 'scan' ? 'scan' : 'add_txn'} bottomInset={bottomInset} resetKey={round}
      footer={<View style={{ alignItems: 'center', paddingTop: 14, paddingBottom: 2 }}><LinkButton onPress={() => save(true)}>Save and add another</LinkButton></View>}
    >
      <SegmentField options={[{ value: 'expense', label: 'Money out' }, { value: 'income', label: 'Money in' }]} value={type} onChange={changeType} />
      <AmountField key={round} value={amount} onChange={setAmount} symbol={sym} autoFocus={initialMode !== 'scan'} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -4 }}>
        <Way icon="camera" label="Scan receipt" active={panel === 'scan'} onPress={() => setPanel(panel === 'scan' ? null : 'scan')} />
        <Way icon="pencil" label="Type it in one line" active={panel === 'text'} onPress={() => setPanel(panel === 'text' ? null : 'text')} />
        <Way icon="receipt" label="Import a file" onPress={() => setImportOpen(true)} />
      </View>
      {panel === 'scan' ? (
        <View style={{ gap: 10 }}>
          {scan.busy ? (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}><ActivityIndicator color={c('primary')} /><Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>Reading the receipt…</Text></View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button icon="camera" variant="secondary" style={{ flex: 1 }} onPress={() => readReceipt(true)}>Take a photo</Button>
              <Button variant="secondary" style={{ flex: 1 }} onPress={() => readReceipt(false)}>Choose a photo</Button>
            </View>
          )}
        </View>
      ) : null}
      {panel === 'text' ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Input placeholder="coffee 4.50 yesterday" value={quick} onChange={(t) => { setQuick(t); setQuickError(null); }} error={quickError} autoFocus /></View>
          <Button variant="secondary" onPress={applyQuick} disabled={!quick.trim()}>Fill in</Button>
        </View>
      ) : null}
      {scan.error ? <FieldHint error>{scan.error}</FieldHint> : null}
      {receipt ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: c('surfaceSecondary') }}>
          <Icon name="receipt" size={16} color={c('fgMuted')} />
          <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fg') }}>{scan.filled ? scan.note : 'Receipt attached.'}</Text>
          <LinkButton onPress={() => { setReceipt(null); setScan({ busy: false, error: null, filled: false }); }}>Remove</LinkButton>
        </View>
      ) : null}

      <Input label={type === 'expense' ? 'Where or what (optional)' : 'Note (optional)'} placeholder={type === 'expense' ? 'e.g. the shop’s name' : 'e.g. March pay'} value={note} onChange={setNote} />

      {splits ? (
        <View style={{ gap: 14 }}>
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <FieldLabel>Split between categories</FieldLabel>
            <Text style={{ fontSize: 13, fontFamily: ff.semi, color: splitDone ? c('income') : c('warning') }}>{splitDone ? 'Adds up' : splitLeft === 0 ? 'Fill in each part' : `${money(Math.abs(splitLeft), { currency, reveal: true })} ${splitLeft > 0 ? 'left' : 'over'}`}</Text>
          </View>
          {splits.map((s, i) => (
            <SplitRow key={i} index={i} split={s} sym={sym} cats={cats} onChange={(p) => setSplit(i, p)} onRemove={splits.length > 2 ? () => setSplits(splits.filter((_, j) => j !== i)) : null} />
          ))}
          <LinkButton icon="plus" onPress={() => setSplits([...splits, { category: '', amount: splitLeft > 0 ? amountToInput(splitLeft) : '' }])}>Add another part</LinkButton>
        </View>
      ) : (
        <View>
          <CategoryField label={type === 'expense' ? 'Category' : 'Where from'} categories={cats} value={category} onChange={pickCategory} hint={guessed ? 'Filled in for you. Tap another to change it.' : undefined} />
          {!category && cats.length > 1 && note.trim().length > 2 ? (
            <View style={{ alignSelf: 'flex-start', marginTop: 12 }}><LinkButton icon="sparkles" onPress={suggestCategory}>{ai.busy ? 'Thinking…' : 'Suggest a category'}</LinkButton></View>
          ) : null}
          {ai.error ? <FieldHint>{ai.error}</FieldHint> : null}
        </View>
      )}

      {accounts.length > 1 ? <AccountField accounts={accounts} value={accountId} onChange={pickAccount} /> : null}
      <DateField label="Date" value={date} onChange={setDate} />
      {type === 'expense' ? (
        <OptionToggle label="Split it" hint="Put parts of it in different categories" on={!!splits} onPress={() => setSplits(splits ? null : [{ category, amount: '' }, { category: '', amount: '' }])} />
      ) : null}
      <OptionToggle label="Repeat every month" hint={recurring ? `Recorded for you again on ${formatDate(advanceDate(date, 'monthly'), 'medium')}` : 'We record it for you from next month'} on={recurring} onPress={() => setRecurring(!recurring)} />

      <ImportWizard open={importOpen} onClose={() => setImportOpen(false)} onDone={() => { if (onSaved) onSaved(); if (onClose) onClose(); }} categories={catData.expense} currency={settings.currency} country={country} />
    </FormSheet>
  );
}

function Way({ icon, label, active, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: !!active }} hitSlop={4} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 9999, backgroundColor: active ? c('primary', 0.14) : c('surfaceSecondary') }, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={14} color={active ? c('primary') : c('fgMuted')} />
      <Text maxFontSizeMultiplier={1.4} style={{ fontSize: 13, fontFamily: ff.med, color: active ? c('primary') : c('fg') }}>{label}</Text>
    </Pressable>
  );
}

function SplitRow({ index, split, sym, cats, onChange, onRemove }) {
  const markDirty = useMarkDirty();
  return (
    <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c('border') }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[num(500), { fontSize: 15, color: c('fgMuted') }]}>{sym}</Text>
        <TextInput value={String(split.amount)} onChangeText={(v) => { markDirty(); onChange({ amount: v }); }} placeholder="0" placeholderTextColor={c('fgMuted')} keyboardType="decimal-pad" accessibilityLabel={`Part ${index + 1} amount`}
          style={[num(600), { flex: 1, minHeight: 44, fontSize: 17, color: c('fg'), backgroundColor: c('input'), borderWidth: 1, borderColor: c('border'), borderRadius: R.input, paddingHorizontal: 12 }]} />
        {onRemove ? <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove part ${index + 1}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={16} color={c('fgMuted')} /></Pressable> : null}
      </View>
      <CategoryField label={null} categories={cats} value={split.category} onChange={(name) => onChange({ category: name })} limit={5} />
    </View>
  );
}

function OptionToggle({ label, hint, on, onPress }) {
  const markDirty = useMarkDirty();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{label}</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted') }}>{hint}</Text>
      </View>
      <Toggle on={on} label={label} onPress={() => { markDirty(); onPress(); }} />
    </View>
  );
}
