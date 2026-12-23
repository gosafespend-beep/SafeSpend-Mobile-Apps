import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, Pressable, Modal, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, ff } from '../theme/tokens';
import { Icon } from '../components';
import { HeroAmount } from '../components/Hero';
import { TxnRow } from '../components/TxnRow';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { queryAll, allRows } from '../lib/query';
import { expenseRow, categoryNamer, newestFirst } from '../lib/txnRows';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { usePeriod } from '../contexts/PeriodContext';
import { useFx } from '../contexts/FxContext';
import SystemBarBacking from '../components/SystemBarBacking';

/** The entries behind one category, for the period on screen. */
export default function CategoryDrilldownSheet({ open, onClose, category }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { settings } = useSettings();
  const { start, end, label } = usePeriod();
  const { convert } = useFx();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!open || !category || !user) return;
    setRows(null); setError(null);
    try {
      const [ex, accts, cats] = await queryAll([
        allRows(() => supabase.from('expenses').select('id, amount, note, date, category, account_id, is_recurring, created_at').eq('user_id', user.id).gte('date', start).lt('date', end)),
        supabase.from('accounts').select('id, currency').eq('user_id', user.id),
        supabase.from('categories').select('id, name, icon, color').eq('user_id', user.id),
      ]);
      const categories = cats.data || [];
      // Named here rather than in the query: older rows hold the category's id.
      const name = categoryNamer(categories);
      const currencyOf = {};
      (accts.data || []).forEach((a) => { currencyOf[a.id] = a.currency; });
      setRows((ex.data || []).filter((e) => name(e.category) === category).map((e) => expenseRow(e, { categories, name, currencyOf })).sort(newestFirst));
    } catch (e) { setError(e); }
  }, [open, category, user, start, end]);
  useEffect(() => { load(); }, [load]);

  const cur = settings.currency;
  const total = (rows || []).reduce((s, r) => s + convert(r.amount, r.currency || cur, cur), 0);

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <View style={{ flex: 1, backgroundColor: c('bg'), paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14 }}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.bold, color: c('fg') }}>{category}</Text>
            <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{label}</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={6} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c('surfaceSecondary'), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={18} color={c('fgMuted')} />
          </Pressable>
        </View>
        {error ? <ErrorState onRetry={load} /> : !rows ? <ScreenSkeleton rows={5} hero={false} /> : (
          <FlatList
            data={rows} keyExtractor={(r) => r.id} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            ListHeaderComponent={<View style={{ paddingHorizontal: 18, paddingBottom: 12 }}><HeroAmount value={total} format={(n) => money(n, { currency: cur })} note={`${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`} /></View>}
            ListEmptyComponent={<Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', padding: 24 }}>Nothing here for this period.</Text>}
            renderItem={({ item, index }) => <TxnRow txn={item} currency={cur} showDate last={index === rows.length - 1} />}
          />
        )}
        <SystemBarBacking />
      </View>
    </Modal>
  );
}
