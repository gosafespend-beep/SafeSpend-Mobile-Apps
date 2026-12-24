import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import { FlowList } from '../components/motion';
import { c, ff, num } from '../theme/tokens';
import { ProgressBar, SectionHeader, Button, Badge, LinkButton, MenuButton } from '../components';
import { Hero, HeroAmount } from '../components/Hero';
import { OptionCards } from '../components/fields';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { durationLabel, wholePct } from '../lib/payoff';
import { useDebts } from '../hooks/useDebts';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useCelebration } from '../contexts/CelebrationContext';
import { AddDebtSheet, PaymentSheet } from '../sheets/DebtSheets';

export const deleteDebt = (d, done) => confirmDelete({
  title: `Delete ${d.name}?`, message: 'The debt and its payment history are removed. This can’t be undone.',
  run: async () => {
    await mustSucceed(supabase.from('debt_payments').delete().eq('debt_id', d.id));
    await mustSucceed(supabase.from('debts').delete().eq('id', d.id));
  },
  done,
});

/** How long at the minimum payment, or why that can't be said. */
export function payoffText(d) {
  if (d.nativeCurrent <= 0) return 'Paid off';
  if (!d.payoff) return 'Add a minimum payment to see how long this takes';
  if (d.payoff.never) return 'The minimum payment doesn’t cover the interest, so this debt keeps growing';
  return `${durationLabel(d.payoff.months)} at the minimum payment`;
}

export default function DebtScreen({ onOpen }) {
  const [method, setMethod] = useState('avalanche');
  const { ordered, total, totalStart, paid, loaded, empty, error, reload } = useDebts(method);
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const { celebrate } = useCelebration();
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });
  const [sheet, setSheet] = useState(null); // { kind: 'form' | 'pay', debt }
  const [menu, setMenu] = useState(null);
  const before = useRef(null);

  // Only when a debt reaches zero now; never on first load.
  useEffect(() => {
    if (!loaded) return;
    const clear = new Set(ordered.filter((d) => d.nativeCurrent <= 0).map((d) => d.id));
    const was = before.current;
    before.current = clear;
    const done = was && ordered.find((d) => clear.has(d.id) && !was.has(d.id));
    if (done) celebrate(`${done.name} is paid off.`);
  }, [ordered, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const open = (kind, debt = null) => requireWrite('debt', () => setSheet({ kind, debt }));
  const owing = ordered.filter((d) => d.nativeCurrent > 0);
  // Debts in another currency are converted, so the total is close, not exact.
  const approx = ordered.some((d) => d.currency !== settings.currency) ? '≈ ' : '';
  const pct = totalStart > 0 ? (paid / totalStart) * 100 : 0;

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      {empty ? (
        // Only debts added here are known, so never claim someone owes nothing.
        <EmptyState mascot="card" title="No debts added" message="Add a loan or a card you are paying down, and see how long it takes and what the interest costs." actionLabel="Add a debt" onAction={() => open('form')} />
      ) : (
        <Hero tone={total > 0 ? c('warning') : c('income')}>
          <HeroAmount label="Left to pay" value={total} format={(n) => `${approx}${m0(n)}`} />
          <View style={{ marginTop: 12, marginBottom: 6 }}><ProgressBar value={pct} color={c('income')} height={8} /></View>
          <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{`${m0(paid)} of ${m0(totalStart)} paid (${wholePct(pct)}%)`}</Text>
        </Hero>
      )}

      {owing.length > 1 ? (
        <OptionCards label="Where should extra money go first?" value={method} onChange={setMethod} options={[
          { value: 'avalanche', label: 'Highest interest', hint: 'Costs you the least in the end.' },
          { value: 'snowball', label: 'Smallest debt', hint: 'Clears one debt soonest.' },
        ]} />
      ) : null}

      {empty ? null : <SectionHeader title="Your debts" action={<LinkButton icon="plus" onPress={() => open('form')}>Add a debt</LinkButton>} />}
      <FlowList gap={12}>
        {ordered.map((d) => {
          const m = (n) => money(n, { currency: d.currency, cents: false });
          const share = d.nativeStarting > 0 ? ((d.nativeStarting - d.nativeCurrent) / d.nativeStarting) * 100 : 0;
          const first = owing.length > 1 && d.id === owing[0].id;
          const clear = d.nativeCurrent <= 0;
          return (
            <View key={d.id} style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: first ? c('primary', 0.6) : c('border'), borderRadius: 14, padding: 14, gap: 10 }}>
              {first ? <Badge variant="primary">Put extra money here</Badge> : null}
              <Pressable onPress={() => onOpen && onOpen(d)} accessible={false} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.7 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{d.name}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{[`${d.apr}% a year`, d.nativeMin > 0 ? `${m(d.nativeMin)} a month` : null].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text style={[num(600), { fontSize: 15, color: clear ? c('income') : c('fg') }]}>{m(d.nativeCurrent)}</Text>
                <MenuButton onPress={() => setMenu(d)} label={`Options for ${d.name}`} />
              </Pressable>
              <ProgressBar value={share} color={c('income')} />
              <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: d.payoff?.never ? c('expense') : c('fgMuted') }}>{payoffText(d)}</Text>
              {clear ? null : <Button block size="sm" variant="secondary" icon="plus" onPress={() => open('pay', d)}>Add a payment</Button>}
            </View>
          );
        })}
      </FlowList>

      <AddDebtSheet open={sheet?.kind === 'form'} editing={sheet?.debt || null} onClose={() => setSheet(null)} />
      <PaymentSheet open={sheet?.kind === 'pay'} debt={sheet?.debt} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.name} onClose={() => setMenu(null)} options={menu ? [
        { label: 'Add a payment', icon: 'plus', onPress: () => open('pay', menu) },
        { label: 'Edit', icon: 'pencil', onPress: () => open('form', menu) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => deleteDebt(menu) },
      ] : []} />
    </View>
  );
}
