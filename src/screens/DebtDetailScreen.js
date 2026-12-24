import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Card, ProgressBar, Button, ListRow } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { wholePct } from '../lib/payoff';
import { formatDate } from '../lib/date';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useDebts } from '../hooks/useDebts';
import { useDebtPayments } from '../hooks/useDetails';
import { AddDebtSheet, PaymentSheet } from '../sheets/DebtSheets';
import { deleteDebt, payoffText } from './DebtScreen';

export default function DebtDetailScreen({ debt, onClose }) {
  const { ordered, loaded: ready } = useDebts();
  const { requireWrite } = useEntitlement();
  const { items, loaded, error, reload } = useDebtPayments(debt?.id);
  const [sheet, setSheet] = useState(null); // 'pay' | 'form'
  const d = ready ? ordered.find((x) => x.id === debt?.id) : debt;
  if (!d) return ready ? <EmptyState icon="creditCard" title="This debt is gone" message="It was deleted, maybe on another device." /> : <ScreenSkeleton />;

  const m = (n) => money(n, { currency: d.currency });
  const paid = Math.max(0, d.nativeStarting - d.nativeCurrent);
  const pct = d.nativeStarting > 0 ? (paid / d.nativeStarting) * 100 : 0;
  const clear = d.nativeCurrent <= 0;
  const open = (what) => requireWrite('debt', () => setSheet(what));

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Hero tone={clear ? c('income') : c('warning')}>
        <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg'), marginBottom: 10 }}>{d.name}</Text>
        <HeroAmount label="Left to pay" value={d.nativeCurrent} format={m} />
        <View style={{ marginTop: 12, marginBottom: 6 }}><ProgressBar value={pct} color={c('income')} height={8} /></View>
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`${m(paid)} of ${m(d.nativeStarting)} paid (${wholePct(pct)}%)`}</Text>
      </Hero>

      {clear ? null : <Button block size="lg" icon="plus" onPress={() => open('pay')}>Add a payment</Button>}

      <Card title="The plan">
        <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.med, color: d.payoff?.never ? c('expense') : c('fg'), marginBottom: 6 }}>{`${payoffText(d)}.`}</Text>
        <Facts items={[
          { label: 'Interest per year', value: `${d.apr}%`, line: true },
          { label: 'Minimum payment', value: d.nativeMin > 0 ? m(d.nativeMin) : 'Not set', text: !(d.nativeMin > 0) },
          d.payoff?.interest > 0 && { label: 'Interest you would pay', value: m(d.payoff.interest) },
          d.dueDay && { label: 'Due each month', value: `Day ${d.dueDay}`, text: true },
        ]} />
      </Card>

      <Card title="Payments" padded={false}>
        {!loaded ? (error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton rows={2} hero={false} />) : !items.length ? (
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), padding: 16, paddingTop: 6 }}>No payments yet.</Text>
        ) : items.map((p, i) => (
          <ListRow key={p.id} title={formatDate(p.date, 'medium')} subtitle={p.note || undefined} right={m(p.amount)} last={i === items.length - 1} />
        ))}
      </Card>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="pencil" onPress={() => open('form')}>Edit</Button></View>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="trash" style={{ color: c('expense') }} onPress={() => deleteDebt(d, onClose)}>Delete</Button></View>
      </View>

      <PaymentSheet open={sheet === 'pay'} debt={d} onClose={() => setSheet(null)} />
      <AddDebtSheet open={sheet === 'form'} editing={d} onClose={() => setSheet(null)} />
    </View>
  );
}
