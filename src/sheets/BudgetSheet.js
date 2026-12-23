import React, { useState, useEffect } from 'react';
import { View, Text, Alert, ActivityIndicator } from 'react-native';
import { FormSheet, AmountField, FieldLabel } from '../components/FormSheet';
import { CategoryField, useFormSave } from '../components/fields';
import { Icon, Button } from '../components';
import { c, ff, hsl } from '../theme/tokens';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { parseAmount, amountToInput } from '../lib/amount';
import { addStandardCategories } from '../lib/onboardingSeed';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { currencySymbol } from '../lib/format';
import { useCategories } from '../hooks/useCategories';
import { bumpRefresh } from '../contexts/RefreshContext';

/**
 * Create or edit a monthly limit for a category. `editing` is a row from
 * useBudget; `budgetedIds` already have a limit and are left out when adding.
 */
export default function BudgetSheet({ open, onClose, onSaved, editing = null, budgetedIds = [], bottomInset = 0 }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { data: catData, loading } = useCategories();
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const { saving, error, setError, run } = useFormSave(open);
  const currency = editing?.currency || settings.currency;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setLimit(editing ? amountToInput(editing.nativeLimit) : '');
  }, [open, editing]);

  const all = catData.expense;
  const pickable = all.filter((cat) => !budgetedIds.includes(cat.id));
  const chosen = editing || pickable.find((x) => x.name === name) || (pickable.length === 1 ? pickable[0] : null);

  const finish = () => { bumpRefresh(); if (onSaved) onSaved(); if (onClose) onClose(); };
  const save = async () => {
    const value = parseAmount(limit);
    if (!chosen) { setError('Choose a category.'); return; }
    if (value <= 0) { setError('Enter a monthly limit above 0.'); return; }
    // The limit is stored with the currency it was typed in, so 5,000 shillings
    // can never be read back as 5,000 dollars.
    if (await run(() => mustSucceed(supabase.from('budgets').upsert(
      { user_id: user.id, category_id: chosen.id, monthly_limit: value, currency },
      { onConflict: 'user_id,category_id' },
    )))) finish();
  };

  const remove = () => Alert.alert(`Remove the ${editing.name} budget?`, 'Your spending stays. Only the limit goes.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { if (await run(() => mustSucceed(supabase.from('budgets').delete().eq('user_id', user.id).eq('category_id', editing.id)))) finish(); } },
  ]);

  const noneLeft = !editing && !loading && pickable.length === 0;
  return (
    <FormSheet open={open} onClose={onClose} title={editing ? 'Edit budget' : 'Add budget'} onSave={noneLeft ? undefined : save} saving={saving} saveLabel={editing ? 'Save changes' : 'Add budget'} error={error} bottomInset={bottomInset}>
      {editing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: hsl(editing.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={editing.icon} size={18} color={hsl(editing.color)} />
          </View>
          <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{editing.name}</Text>
        </View>
      ) : noneLeft ? (
        <View style={{ gap: 12 }}>
          <FieldLabel>{all.length ? 'Every category has a budget' : 'You need a category first'}</FieldLabel>
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>
            {all.length ? 'Close this and tap a budget to change its limit.' : 'We can add a standard set such as groceries, transport and dining out. You can rename or delete them later.'}
          </Text>
          {all.length ? null : <Button onPress={async () => { if (await run(() => addStandardCategories(supabase, user.id))) bumpRefresh(); }} disabled={saving}>{saving ? 'Adding…' : 'Add standard categories'}</Button>}
        </View>
      ) : loading && !all.length ? <ActivityIndicator color={c('primary')} /> : (
        <CategoryField categories={pickable} value={chosen?.name || ''} onChange={setName} />
      )}
      {noneLeft ? null : <AmountField label="Monthly limit" value={limit} onChange={setLimit} symbol={currencySymbol(currency)} />}
      {editing ? <Button block variant="ghost" icon="trash" style={{ color: c('expense') }} onPress={remove} disabled={saving}>Remove budget</Button> : null}
    </FormSheet>
  );
}
