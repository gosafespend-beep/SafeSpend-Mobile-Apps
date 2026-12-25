import React, { useState } from 'react';
import { View, Text, ActivityIndicator, Alert } from 'react-native';
import { FormSheet, ChipField } from '../components/FormSheet';
import { AccountField } from '../components/fields';
import { formatDate } from '../lib/date';
import { failureText } from '../lib/confirm';
import { isNetworkError } from '../lib/query';
import { useToast } from '../contexts/ToastContext';
import { c, ff, num } from '../theme/tokens';
import { LinkButton } from '../components';
import { money } from '../lib/format';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../hooks/useAccounts';
import { readTransactionFile, rowsToTransactions, importCSVTransactions, parseStatement, autoCategorizeRows } from '../lib/dataManagement';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { track } from '../lib/analytics';

const FIELDS = [
  { key: 'date', label: 'Date', required: true },
  { key: 'amount', label: 'Amount' },
  { key: 'type', label: 'In or out' },
  { key: 'category', label: 'Category' },
  { key: 'note', label: 'What it was' },
  { key: 'debit', label: 'Money out' },
  { key: 'credit', label: 'Money in' },
];

/** Our own messages are written for people; the server's are not. */
const why = (e) => (isNetworkError(e) ? failureText(e) : e?.message && !e.code ? e.message : failureText(e));

export default function ImportWizard({ open, onClose, onDone, categories = [], currency, country = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { bump } = useRefresh();
  const { show } = useToast();
  const { settings } = useSettings();
  const { data: acctData } = useAccounts();
  const { convert, hasRate } = useFx();
  const accounts = acctData?.accounts?.filter((a) => a.isActive) || [];
  const cur = currency || settings.currency;
  const [step, setStep] = useState('upload'); // upload | mapping | extracting | preview | importing
  const [file, setFile] = useState(null); // { kind:'sheet', headers, rows, auto } | { kind:'pdf', base64, mimeType }
  const [mapping, setMapping] = useState(null);
  const [items, setItems] = useState([]); // normalized transactions ready to import
  const [accountId, setAccountId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(8);

  // Default the reconcile-to account to the first one (once accounts load).
  React.useEffect(() => { if (accountId == null && accounts.length) setAccountId(accounts[0].id); }, [accounts, accountId]);

  // Imported amounts are stored in the TARGET ACCOUNT's currency, not the display
  // currency — so the preview must be denominated that way too. Previewing a KES
  // statement bound for a KES account as "-$2,340" was actively misleading: right
  // number, wrong unit, on the one screen whose whole job is letting the user
  // check the figures before they're written.
  const targetCur = accounts.find((a) => a.id === accountId)?.currency || cur;
  const m0 = (n) => money(n, { currency: targetCur, cents: false });

  const reset = () => { setStep('upload'); setFile(null); setMapping(null); setItems([]); setShown(8); setBusy(false); };
  const close = () => { reset(); onClose && onClose(); };

  const pick = async () => {
    setBusy(true);
    try {
      const res = await readTransactionFile();
      if (!res) { setBusy(false); return; }
      if (res.kind === 'pdf') {
        setFile(res);
        setStep('extracting');
        setBusy(false);
        try {
          track('statement_import_extract');
          const { transactions: txns, statementCurrency, complete } = await parseStatement({
            fileBase64: res.base64, mimeType: res.mimeType,
            categories: categories.map((x) => ({ name: x.name })), currency: cur, country,
          });
          if (!txns.length) {
            Alert.alert('Nothing found', 'We couldn’t find any payments in this file. If it needs a password, save a copy without one and try again.');
            reset();
          } else {
            // Honesty guards: warn when the statement's currency doesn't match the
            // display currency, or when extraction may have stopped early.
            const warnings = [];
            if (statementCurrency && statementCurrency !== cur) warnings.push(`This statement looks like it is in ${statementCurrency}. Pick an account in the same currency.`);
            if (!complete) warnings.push('This statement may be longer than we could read. Check the last date, and import the missing pages on their own.');
            if (warnings.length) Alert.alert('Check before importing', warnings.join('\n\n'));
            setItems(txns);
            setStep('preview');
          }
        } catch (e) {
          Alert.alert('We couldn’t read this file', why(e));
          reset();
        }
      } else {
        setFile(res);
        setMapping(res.auto);
        setStep('mapping');
        setBusy(false);
      }
    } catch (e) {
      Alert.alert('We couldn’t open this file', why(e));
      setBusy(false);
    }
  };

  // Sheet path: apply the column mapping, then best-effort AI-categorize blanks.
  const goPreview = async () => {
    const rows = rowsToTransactions(file.rows, mapping, settings.dateFormat !== 'MM/DD/YYYY');
    if (mapping.date < 0) { Alert.alert('Which column has the date?', 'Choose it above and try again.'); return; }
    if (mapping.amount < 0 && mapping.debit < 0 && mapping.credit < 0) { Alert.alert('Which column has the amount?', 'Choose Amount, or Money out and Money in.'); return; }
    if (rows.length === 0) { Alert.alert('Nothing found', 'No rows fit these columns. Check your choices.'); return; }
    setBusy(true);
    let final = rows;
    let aiStats = null;
    try {
      final = await autoCategorizeRows(rows, categories, { currency: cur, country, userId: user?.id });
      aiStats = final.aiStats || null;
    } catch { /* best-effort */ }
    setItems(final);
    setStep('preview');
    setBusy(false);
    // Auto-categorization failing used to be invisible: every row simply arrived
    // "Uncategorized" with no explanation, and the user only noticed later when
    // their reports were dominated by it. Say so, once, and only when it's the
    // AI that broke rather than there being nothing to categorize.
    if (aiStats && aiStats.attempted > 0 && aiStats.applied === 0) {
      Alert.alert('No categories this time', 'We couldn’t sort these for you, so they come in as Uncategorized. You can change each one in Activity.');
    }
  };

  const runImport = async () => {
    setStep('importing'); setBusy(true);
    try {
      // Stamp each row's USD value at entry (historical-FX) in the target
      // account's currency; null when the rate is unknown.
      const toUsdFn = (amt) => toUsd(amt, targetCur, { convert, hasRate });
      const { expenses, incomes, skipped } = await importCSVTransactions(user.id, items, accountId, toUsdFn);
      track('statement_import_done', { count: expenses + incomes, skipped, source: file?.kind });
      bump();
      const added = expenses + incomes;
      show(`${added} ${added === 1 ? 'entry' : 'entries'} added${skipped > 0 ? `, ${skipped} you already had` : ''}`);
      onDone && onDone();
      close();
    } catch (e) {
      if (e?.added) bump();
      Alert.alert(e?.added ? `Only ${e.added} of ${items.length} were added` : 'Nothing was imported', e?.added ? 'Try again to add the rest. The ones already in are skipped.' : why(e));
      setStep('preview'); setBusy(false);
    }
  };

  const title = { mapping: 'Match the columns', extracting: 'Reading your file', preview: 'Check before adding', importing: 'Check before adding' }[step] || 'Import from a file';
  const onSave = { upload: pick, mapping: goPreview, preview: runImport }[step];
  const saveLabel = { upload: 'Choose a file', mapping: 'Continue', preview: `Add ${items.length} ${items.length === 1 ? 'entry' : 'entries'}`, importing: 'Adding…' }[step];
  const small = { fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') };
  const total = (type) => items.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0);

  return (
    <FormSheet open={open} onClose={close} title={title} onSave={onSave} saving={busy} saveLabel={saveLabel} bottomInset={bottomInset} feature="import">
      {step === 'upload' ? (
        <>
          <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fg') }}>Use a statement from your bank, as a PDF, a photo, or a CSV or Excel file. You check everything before it is added.</Text>
          <Text style={small}>PDFs and photos are read by an AI service. Entries you already have are skipped.</Text>
        </>
      ) : null}

      {step === 'extracting' ? (
        <View style={{ alignItems: 'center', gap: 14, paddingVertical: 34 }}>
          <ActivityIndicator size="large" color={c('primary')} />
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>Long statements can take a minute.</Text>
        </View>
      ) : null}

      {step === 'mapping' && file?.kind === 'sheet' ? (
        <>
          <Text style={small}>{`${file.name}, ${file.rows.length} rows. Tell us what each column holds.`}</Text>
          {FIELDS.map((f) => (
            <ChipField key={f.key} label={f.required ? `${f.label} (needed)` : f.label} value={mapping[f.key]} onChange={(v) => setMapping({ ...mapping, [f.key]: v })}
              options={[{ value: -1, label: 'None' }, ...file.headers.map((h, i) => ({ value: i, label: h || `Column ${i + 1}` }))]} />
          ))}
        </>
      ) : null}

      {step === 'preview' || step === 'importing' ? (
        <>
          <AccountField label="Which account is this?" accounts={accounts} value={accountId} onChange={setAccountId} />
          <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{[total('expense') > 0 && `${m0(total('expense'))} out`, total('income') > 0 && `${m0(total('income'))} in`].filter(Boolean).join(', ')}</Text>
          <View style={{ borderRadius: 12, backgroundColor: c('surfaceSecondary') }}>
            {items.slice(0, shown).map((r, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c('border') }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }} numberOfLines={1}>{r.note || r.category}</Text>
                  <Text style={small} numberOfLines={1}>{`${formatDate(r.date)} · ${r.category}`}</Text>
                </View>
                <Text style={[num(600), { fontSize: 15, color: r.type === 'income' ? c('income') : c('fg') }]}>{`${r.type === 'income' ? '+' : '-'}${m0(r.amount)}`}</Text>
              </View>
            ))}
          </View>
          {items.length > shown ? <View style={{ alignSelf: 'center' }}><LinkButton onPress={() => setShown(shown + 50)}>{`Show more (${items.length - shown} left)`}</LinkButton></View> : null}
          {file?.kind === 'pdf' ? <Text style={small}>These were read from your file and can be wrong. Check the amounts.</Text> : null}
        </>
      ) : null}
    </FormSheet>
  );
}
