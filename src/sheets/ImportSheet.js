import React, { useState, useEffect } from 'react';
import { View, Text, ActivityIndicator, Alert } from 'react-native';
import { FormSheet } from '../components/FormSheet';
import { OptionCards, useFormSave } from '../components/fields';
import { c, ff, num } from '../theme/tokens';
import { formatDate } from '../lib/date';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useToast } from '../contexts/ToastContext';
import { pickAndValidateBackup, importBackup } from '../lib/dataManagement';
import { plainError } from '../lib/query';

const LABELS = {
  accounts: 'Accounts', categories: 'Categories', income_categories: 'Income categories',
  expenses: 'Expenses', incomes: 'Income', transfers: 'Transfers', budgets: 'Budgets',
  savings_goals: 'Goals', goal_contributions: 'Goal contributions', debts: 'Debts',
  debt_payments: 'Debt payments', bills: 'Bills', bill_statuses: 'Bill payments',
  recurring_transactions: 'Repeating items', assets: 'Things you own', liabilities: 'Things you owe',
  networth_snapshots: 'Net worth history',
};

/**
 * Restore a backup. Adding to what is there is the default; replacing deletes
 * things, so it is a second choice, says so, and asks again.
 */
export default function ImportSheet({ open, onClose, bottomInset = 0 }) {
  const { user } = useAuth();
  const { bump } = useRefresh();
  const { show } = useToast();
  const [preview, setPreview] = useState(null);
  const [mode, setMode] = useState('merge');
  const { saving, error, setError, run } = useFormSave(open);

  const choose = async () => {
    setError(null);
    try {
      const picked = await pickAndValidateBackup();
      if (picked) setPreview(picked);
      else if (!preview && onClose) onClose();
    } catch (e) { setError(plainError(e, { other: 'That file could not be read. Is it a SafeSpend backup?' })); }
  };
  useEffect(() => { if (open) { setPreview(null); setMode('merge'); choose(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const restore = async () => {
    const ok = await run(() => importBackup(user.id, preview.data, mode));
    bump(); // some of it may have been written even when it stopped part-way
    if (!ok) return;
    show(`Restored ${preview.total} entries`, { icon: 'check' });
    if (onClose) onClose();
  };
  const save = () => {
    if (!preview) { choose(); return; }
    if (mode === 'merge') { restore(); return; }
    Alert.alert('Delete everything not in this backup?', 'Anything you added after the backup was made will be deleted for good.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace all', style: 'destructive', onPress: restore },
    ]);
  };

  return (
    <FormSheet open={open} onClose={saving ? undefined : onClose} title="Restore a backup" onSave={save} saving={saving} saveLabel={!preview ? 'Choose a file' : mode === 'merge' ? 'Restore' : 'Replace all'} saveVariant={preview && mode === 'replace' ? 'destructive' : 'primary'} error={error} bottomInset={bottomInset}>
      {!preview && !error ? (
        <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={c('primary')} />
          <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>Reading the file…</Text>
        </View>
      ) : null}
      {preview ? (
        <>
          {preview.exportedAt ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fg') }}>{`Backup made on ${formatDate(new Date(preview.exportedAt), 'medium')}`}</Text> : null}
          <OptionCards value={mode} onChange={setMode} options={[
            { value: 'merge', label: 'Add to what I have', hint: 'Nothing is deleted. Entries in both places go back to how they were in the backup.' },
            { value: 'replace', label: 'Replace everything', hint: 'Deletes whatever is not in the backup.' },
          ]} />
          <View style={{ borderRadius: 12, backgroundColor: c('surfaceSecondary'), overflow: 'hidden' }}>
            {Object.entries(preview.counts).map(([t, n], i) => (
              <View key={t} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c('border', 0.4) }}>
                <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fg') }}>{LABELS[t] || t}</Text>
                <Text style={[num(600), { fontSize: 13, color: c('fgMuted') }]}>{n}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </FormSheet>
  );
}
