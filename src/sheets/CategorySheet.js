import React, { useState, useEffect } from 'react';
import { FormSheet, SegmentField, SwatchPicker } from '../components/FormSheet';
import { useFormSave } from '../components/fields';
import { Input } from '../components';
import { hsl, c } from '../theme/tokens';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { renameRuleCategory } from '../lib/merchantRules';
import { useAuth } from '../contexts/AuthContext';
import { useCategories } from '../hooks/useCategories';
import { COLOR_SWATCHES, EXPENSE_ICONS } from './palette';
import { bumpRefresh } from '../contexts/RefreshContext';

/**
 * Spending stores its category by name, so renaming only the category left all
 * past spending under the old name, outside its own budget. Everything carrying
 * the name moves with it. Safe to run twice if the connection drops half-way.
 */
async function renameEverywhere(uid, kind, from, to) {
  const move = (table, column, narrow = (q) => q) => mustSucceed(narrow(supabase.from(table).update({ [column]: to }).eq('user_id', uid).eq(column, from)));
  if (kind === 'income') {
    await move('incomes', 'source');
    await move('incomes', 'category');
  } else {
    await move('expenses', 'category');
    await move('bills', 'category');
    await renameRuleCategory(uid, from, to);
  }
  await move('recurring_transactions', 'category', (q) => q.eq('type', kind));
}

export default function CategorySheet({ open, onClose, onSaved, kind = 'expense', editing = null, bottomInset = 0 }) {
  const { user } = useAuth();
  const { data } = useCategories();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLOR_SWATCHES[0].value);
  const [icon, setIcon] = useState(EXPENSE_ICONS[0]);
  const [need, setNeed] = useState('want');
  const { saving, error, setError, run } = useFormSave(open);
  const isEdit = !!editing;
  const table = kind === 'income' ? 'income_categories' : 'categories';

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setColor(editing?.color || COLOR_SWATCHES[0].value);
    setIcon(editing?.icon || EXPENSE_ICONS[0]);
    setNeed(editing?.isNeed ? 'need' : 'want');
  }, [open, editing]);

  const save = async () => {
    const next = name.trim();
    if (!next) { setError('Give the category a name.'); return; }
    const taken = (kind === 'income' ? data.income : data.expense).some((x) => x.id !== editing?.id && x.name.trim().toLowerCase() === next.toLowerCase());
    if (taken) { setError(`You already have a category called ${next}.`); return; }
    const fields = { name: next, color, icon, ...(kind === 'income' ? {} : { is_need: need === 'need' }) };
    const ok = await run(async () => {
      if (!isEdit) {
        await mustSucceed(supabase.from(table).insert({ user_id: user.id, ...fields, ...(kind === 'income' ? { is_passive: false } : {}) }));
        return;
      }
      await mustSucceed(supabase.from(table).update(fields).eq('id', editing.id));
      if (next !== editing.name) {
        await renameEverywhere(user.id, kind, editing.name, next).catch(() => {
          throw new Error(`Renamed, but some past entries still say ${editing.name}. Save again to finish.`);
        });
      }
    });
    bumpRefresh();
    if (!ok) return;
    if (onSaved) onSaved();
    if (onClose) onClose();
  };

  const icons = EXPENSE_ICONS.map((i) => ({ value: i, color: i === icon ? hsl(color) : c('swatchIdle'), icon: i }));
  return (
    <FormSheet open={open} onClose={onClose} title={isEdit ? 'Edit category' : kind === 'income' ? 'Add income category' : 'Add spending category'} onSave={save} saving={saving} saveLabel={isEdit ? 'Save changes' : 'Add category'} error={error} bottomInset={bottomInset}>
      <Input label="Name" placeholder={kind === 'income' ? 'e.g. Salary' : 'e.g. Groceries'} hint={isEdit ? 'Past entries move to the new name too.' : undefined} value={name} onChange={setName} />
      {kind === 'expense' ? (
        <SegmentField label="Need or want" options={[{ value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }]} value={need} onChange={setNeed} />
      ) : null}
      <SwatchPicker options={COLOR_SWATCHES} value={color} onChange={setColor} />
      <SwatchPicker label="Icon" options={icons} value={icon} onChange={setIcon} />
    </FormSheet>
  );
}
