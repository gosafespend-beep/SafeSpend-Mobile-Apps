import React, { useState, useMemo } from 'react';
import { View, Text } from 'react-native';
import { c, hsl, ff } from '../theme/tokens';
import { Card, Button, Icon } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { EmptyState } from '../components/EmptyState';
import { money } from '../lib/format';
import { formatDate } from '../lib/date';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useTransactionDetail } from '../hooks/useDetails';
import TransactionEditSheet from '../sheets/TransactionEditSheet';

export default function TransactionDetailScreen({ txn, onClose }) {
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const extra = useTransactionDetail(txn);
  const [editOpen, setEditOpen] = useState(false);

  const note = extra.loaded ? extra.note : txn?.note;
  const accountId = extra.accountId ?? txn?.accountId;
  // The same object between renders, or the form would reset while typing.
  const editing = useMemo(() => (txn ? { ...txn, note, accountId } : null), [txn, note, accountId]);

  if (!txn || extra.gone) return <EmptyState icon="receipt" title="This entry is gone" message="It was deleted, maybe on another device." />;

  const t = txn;
  const income = t.type === 'income';
  const tone = income ? c('income') : t.color ? hsl(t.color) : c('primary');
  const [prefix, rawId] = String(t.id).split(/-(.+)/);
  const remove = () => confirmDelete({
    id: t.id, title: `Delete ${t.label}?`, message: 'This can’t be undone.', done: onClose,
    run: () => mustSucceed(supabase.from(prefix === 'i' ? 'incomes' : 'expenses').delete().eq('id', rawId)),
  });

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Hero tone={tone} style={{ alignItems: 'center', gap: 6 }}>
        <View style={{ width: 52, height: 52, borderRadius: 16, marginBottom: 6, backgroundColor: c('surfaceSecondary'), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={t.icon} size={24} color={tone} />
        </View>
        <HeroAmount center label={income ? 'Money in' : 'Money out'} value={t.amount} format={(n) => `${income ? '+' : '-'}${money(n, { currency: t.currency || settings.currency })}`} color={income ? c('income') : c('fg')} />
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg'), textAlign: 'center' }}>{t.label}</Text>
      </Hero>

      <Card>
        <Facts items={[
          { label: income ? 'Source' : 'Category', value: t.cat, text: true },
          { label: 'Account', value: extra.account || (extra.loaded ? 'None' : '…'), text: true },
          { label: 'Date', value: formatDate(t.date, 'long'), text: true },
          t.time && { label: 'Added at', value: t.time, text: true },
          note && note !== t.label && { label: 'Note', value: note, text: true },
          t.isRecurring && { label: 'Repeats', value: 'Recorded for you', text: true },
        ]} />
      </Card>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="pencil" onPress={() => requireWrite('edit_txn', () => setEditOpen(true))}>Edit</Button></View>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="trash" style={{ color: c('expense') }} onPress={remove}>Delete</Button></View>
      </View>

      <TransactionEditSheet open={editOpen} txn={editing} onClose={() => setEditOpen(false)} onSaved={onClose} />
    </View>
  );
}
