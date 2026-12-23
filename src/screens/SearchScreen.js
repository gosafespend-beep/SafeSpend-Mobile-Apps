import React, { useState, useMemo } from 'react';
import { View, Text } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Input, Card, SectionHeader } from '../components';
import { Facts } from '../components/Hero';
import { TxnRow } from '../components/TxnRow';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { useTransactions } from '../hooks/useTransactions';
import { useSettings } from '../contexts/SettingsContext';

const SHOWN = 100;

/** Search everything ever logged, by name, note, category or amount. */
export default function SearchScreen({ onOpenTxn }) {
  const [query, setQuery] = useState('');
  const { days, loaded, error, reload } = useTransactions('All', { allTime: true });
  const { settings } = useSettings();
  const m = (n) => money(n, { currency: settings.currency });

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    const digits = q.replace(/,/g, '');
    return days.flatMap((d) => d.items).filter((t) => [t.label, t.cat, t.note].some((x) => String(x || '').toLowerCase().includes(q))
      || (/^\d+(\.\d*)?$/.test(digits) && String(t.amount).startsWith(digits)));
  }, [days, q]);
  const sum = (type) => results.filter((t) => t.type === type).reduce((s, t) => s + t.shown, 0);
  const out = sum('expense');
  const inn = sum('income');

  let body;
  if (!q) body = <EmptyState icon="search" title="Search everything" message="Try a shop, a note, a category or an amount." />;
  else if (!loaded) body = error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton rows={4} hero={false} />;
  else if (!results.length) body = <EmptyState icon="search" title="Nothing found" message={`No activity matches “${query.trim()}”.`} />;
  else {
    body = (
      <>
        <Card style={{ marginTop: 14 }}>
          <Facts items={[
            { label: 'Found', value: String(results.length), text: true },
            out > 0 && { label: 'Money out', value: m(out) },
            inn > 0 && { label: 'Money in', value: m(inn), color: c('income') },
          ]} />
        </Card>
        <SectionHeader title={results.length > SHOWN ? `Latest ${SHOWN}` : 'Results'} />
        <Card padded={false}>
          {results.slice(0, SHOWN).map((t, i, list) => <TxnRow key={t.id} txn={t} currency={settings.currency} showDate last={i === list.length - 1} onPress={() => onOpenTxn && onOpenTxn(t)} />)}
        </Card>
        {results.length > SHOWN ? <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', marginTop: 12 }}>Add another word to narrow it down.</Text> : null}
      </>
    );
  }
  return (
    <View style={{ padding: 14, paddingBottom: 28 }}>
      <Input leading="search" placeholder="Shop, note, category or amount" value={query} onChange={setQuery} autoFocus autoCapitalize="none" />
      {body}
    </View>
  );
}
