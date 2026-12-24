import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import { FlowList } from '../components/motion';
import { c, hsl, ff, numText } from '../theme/tokens';
import { SectionHeader, RingProgress, Icon, Button, LinkButton, MenuButton } from '../components';
import { Hero, HeroAmount } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useGoals } from '../hooks/useGoals';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useCelebration } from '../contexts/CelebrationContext';
import { useToast } from '../contexts/ToastContext';
import { AddGoalSheet, ContributionSheet } from '../sheets/GoalSheets';

export const deleteGoal = (g, done) => confirmDelete({
  title: `Delete ${g.name}?`,
  message: 'The goal and its history go. Money you set aside for it counts as spendable again. This can’t be undone.',
  run: async () => {
    await mustSucceed(supabase.from('goal_contributions').delete().eq('goal_id', g.id));
    await mustSucceed(supabase.from('savings_goals').delete().eq('id', g.id));
  },
  done,
});

export const goalPct = (g) => (g.nativeTarget > 0 ? Math.min(100, (g.nativeCurrent / g.nativeTarget) * 100) : 0);

/** One line on where a goal stands. */
export function goalStatus(g, m0) {
  if (g.done) return 'Reached. Its money stays set aside until you delete the goal.';
  if (g.late) return `The date passed on ${g.deadline}. Pick a new one or keep going.`;
  if (g.deadline) return g.perMo ? `${m0(g.perMo)} a month to get there by ${g.deadline}` : `By ${g.deadline}`;
  return 'No date set';
}

export default function GoalsScreen({ onOpen }) {
  const { data, error, reload } = useGoals();
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const { celebrate } = useCelebration();
  const { show } = useToast();
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });
  const own = (g) => (n) => money(n, { currency: g.currency, cents: false });
  const [sheet, setSheet] = useState(null); // { kind: 'form' | 'add', goal }
  const [menu, setMenu] = useState(null);
  const before = useRef(null);

  // Only when a goal crosses the line now; never on first load.
  useEffect(() => {
    if (!data) return;
    const done = new Set(data.goals.filter((g) => g.done).map((g) => g.id));
    const half = new Set(data.goals.filter((g) => !g.done && goalPct(g) >= 50).map((g) => g.id));
    const was = before.current;
    before.current = { done, half };
    if (!was) return;
    const reached = data.goals.find((g) => done.has(g.id) && !was.done.has(g.id));
    const halfway = data.goals.find((g) => half.has(g.id) && !was.half.has(g.id) && !was.done.has(g.id));
    if (reached) celebrate(`You reached ${reached.name}.`);
    else if (halfway) show(`Halfway to ${halfway.name}`, { icon: 'target' });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const open = (kind, goal = null) => requireWrite('goal', () => setSheet({ kind, goal }));
  const active = data.goals.filter((g) => !g.done);
  const reached = data.goals.filter((g) => g.done);

  const row = (g) => {
    const pct = goalPct(g);
    const f = own(g);
    // perMo is worked out in the display currency.
    const status = goalStatus(g, m0);
    return (
      <View key={g.id} style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, padding: 14, gap: 12 }}>
        <Pressable onPress={() => onOpen && onOpen(g)} accessible={false} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14 }, pressed && { opacity: 0.7 }]}>
          <RingProgress percentage={pct} size={60} strokeWidth={6} color={hsl(g.color)}>
            {g.done ? <Icon name="check" size={22} color={c('income')} stroke={2.5} /> : <Icon name={g.icon} size={20} color={hsl(g.color)} />}
          </RingProgress>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{g.name}</Text>
            <Text style={[numText(' of'), { fontSize: 15, color: c('fg'), marginTop: 2 }]}>{`${f(g.nativeCurrent)} of ${f(g.nativeTarget)}`}</Text>
            <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: g.late ? c('warning') : c('fgMuted'), marginTop: 2 }}>{status}</Text>
          </View>
          <MenuButton onPress={() => setMenu(g)} label={`Options for ${g.name}`} />
        </Pressable>
        {g.done ? null : <Button block size="sm" variant="secondary" icon="plus" onPress={() => open('add', g)}>Add money</Button>}
      </View>
    );
  };

  const approx = data.goals.some((g) => g.currency !== settings.currency) ? '≈ ' : '';

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      {!data.goals.length ? (
        <EmptyState mascot="jar" title="What are you saving for?" message="A trip, a cushion, a laptop. What you set aside comes out of Safe to Spend, so you don’t spend it by accident." actionLabel="Set a goal" onAction={() => open('form')} />
      ) : (
        <Hero>
          <HeroAmount label="Set aside for goals" value={data.totalCurrent} format={(n) => `${approx}${m0(n)}`} note={`of ${m0(data.totalTarget)} in ${data.goals.length} goal${data.goals.length === 1 ? '' : 's'}`} />
        </Hero>
      )}
      {active.length || reached.length ? <SectionHeader title="In progress" action={<LinkButton icon="plus" onPress={() => open('form')}>Set a goal</LinkButton>} /> : null}
      <FlowList gap={12}>{active.map(row)}</FlowList>
      {reached.length ? <SectionHeader title="Reached" /> : null}
      <FlowList gap={12}>{reached.map(row)}</FlowList>

      <AddGoalSheet open={sheet?.kind === 'form'} editing={sheet?.goal || null} onClose={() => setSheet(null)} />
      <ContributionSheet open={sheet?.kind === 'add'} goal={sheet?.goal} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.name} onClose={() => setMenu(null)} options={menu ? [
        { label: 'Add money', icon: 'plus', onPress: () => open('add', menu) },
        { label: 'Edit', icon: 'pencil', onPress: () => open('form', menu) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => deleteGoal(menu) },
      ] : []} />
    </View>
  );
}
