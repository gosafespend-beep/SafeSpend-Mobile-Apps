import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { c, hsl, ff, num } from '../theme/tokens';
import { Card, RingProgress, Icon, Button, ListRow } from '../components';
import { Hero, Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { wholePct } from '../lib/payoff';
import { formatDate } from '../lib/date';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useGoals } from '../hooks/useGoals';
import { useGoalContributions } from '../hooks/useDetails';
import { AddGoalSheet, ContributionSheet } from '../sheets/GoalSheets';
import { deleteGoal, goalPct, goalStatus } from './GoalsScreen';

export default function GoalDetailScreen({ goal, onClose }) {
  const { data } = useGoals();
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const { items, loaded, error, reload } = useGoalContributions(goal?.id);
  const [sheet, setSheet] = useState(null); // 'add' | 'form'
  // Read it again rather than trusting the tapped row, which goes stale.
  const g = data ? data.goals.find((x) => x.id === goal?.id) : goal;
  if (!g) return data ? <EmptyState icon="target" title="This goal is gone" message="It was deleted, maybe on another device." /> : <ScreenSkeleton />;

  const m = (n) => money(n, { currency: g.currency });
  const m0 = (n) => money(n, { currency: g.currency, cents: false });
  const shown = (n) => money(n, { currency: settings.currency, cents: false });
  const pct = goalPct(g);
  const left = Math.max(0, g.nativeTarget - g.nativeCurrent);
  const open = (what) => requireWrite('goal', () => setSheet(what));

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Hero tone={hsl(g.color)} style={{ alignItems: 'center' }}>
        <RingProgress percentage={pct} size={128} strokeWidth={9} color={hsl(g.color)}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Icon name={g.done ? 'check' : g.icon} size={26} color={g.done ? c('income') : hsl(g.color)} />
            <Text maxFontSizeMultiplier={1.2} style={[num(700), { fontSize: 17, color: c('fg') }]}>{`${wholePct(pct)}%`}</Text>
          </View>
        </RingProgress>
        <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.bold, color: c('fg'), marginTop: 14, textAlign: 'center' }}>{g.name}</Text>
        <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: g.late ? c('warning') : c('fgMuted'), marginTop: 4, textAlign: 'center' }}>{goalStatus(g, shown)}</Text>
        {g.done ? null : <Button icon="plus" style={{ alignSelf: 'center', marginTop: 16 }} onPress={() => open('add')}>Add money</Button>}
      </Hero>

      <Card>
        <Facts items={[
          { label: 'Set aside', value: m(g.nativeCurrent) },
          { label: 'Target', value: m(g.nativeTarget) },
          left > 0 && { label: 'Still to go', value: m(left) },
          g.linkedAccountName && { label: 'Kept in', value: g.linkedAccountName, text: true },
        ]} />
        <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 6 }}>
          {g.linkedAccountName ? 'Money added here is moved to that account.' : 'This money still sits in your spending accounts. Safe to Spend leaves it out.'}
        </Text>
      </Card>

      <Card title="Added so far" padded={false}>
        {!loaded ? (error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton rows={2} hero={false} />) : !items.length ? (
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), padding: 16, paddingTop: 6 }}>Nothing added yet.</Text>
        ) : items.map((x, i) => (
          <ListRow key={x.id} title={formatDate(x.date, 'medium')} subtitle={x.note || undefined} right={`${x.amount < 0 ? '' : '+'}${m0(x.amount)}`} last={i === items.length - 1} />
        ))}
      </Card>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="pencil" onPress={() => open('form')}>Edit</Button></View>
        <View style={{ flex: 1 }}><Button block variant="outline" icon="trash" style={{ color: c('expense') }} onPress={() => deleteGoal(g, onClose)}>Delete</Button></View>
      </View>

      <AddGoalSheet open={sheet === 'form'} editing={g} onClose={() => setSheet(null)} />
      <ContributionSheet open={sheet === 'add'} goal={g} onClose={() => setSheet(null)} />
    </View>
  );
}
