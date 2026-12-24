import React, { useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { FlowList } from '../components/motion';
import { c, hsl, ff, numText } from '../theme/tokens';
import { ProgressBar, SectionHeader, Icon, Toggle, Card, Button, LinkButton } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { FormSheet } from '../components/FormSheet';
import { useFormSave } from '../components/fields';
import { PeriodSelector } from '../components/PeriodSelector';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { failureText } from '../lib/confirm';
import { useBudget, suggestBudgets, applyAutoBudget } from '../hooks/useBudget';
import { useBigText } from '../hooks/useBigText';
import { usePeriod } from '../contexts/PeriodContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useToast } from '../contexts/ToastContext';
import { bumpRefresh } from '../contexts/RefreshContext';
import { useFx } from '../contexts/FxContext';
import BudgetSheet from '../sheets/BudgetSheet';

/** Suggested limits, shown before anything changes. */
function SuggestSheet({ rows, onClose, m0, current }) {
  const { saving, error, run } = useFormSave(!!rows);
  const { show } = useToast();
  const save = async () => {
    let n = 0;
    if (!(await run(async () => { n = await applyAutoBudget(rows); }))) return;
    bumpRefresh();
    show(`${n} ${n === 1 ? 'budget' : 'budgets'} set`);
    onClose();
  };
  return (
    <FormSheet open={!!rows} onClose={onClose} title="Suggested budgets" onSave={save} saving={saving} saveLabel="Use these limits" error={error}>
      <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted') }}>Your monthly average over the last few months, rounded up. You can change any of them afterwards.</Text>
      <Facts items={(rows || []).map((r) => ({
        label: r.name,
        value: current[r.category_id] ? `${m0(current[r.category_id])} → ${m0(r.monthly_limit)}` : m0(r.monthly_limit),
      }))} />
    </FormSheet>
  );
}

export default function BudgetScreen() {
  const bigText = useBigText();
  const { data, error, reload } = useBudget();
  const { settings, setBudgetRollover } = useSettings();
  const { user } = useAuth();
  const { convert } = useFx();
  const { mode, label } = usePeriod();
  const { requireWrite } = useEntitlement();
  const [sheet, setSheet] = useState(null); // { editing }
  const [suggested, setSuggested] = useState(null);
  const [looking, setLooking] = useState(false);
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });

  const suggest = async () => {
    if (!requireWrite('auto_budget')) return;
    setLooking(true);
    try {
      const rows = await suggestBudgets(user.id, convert, settings.currency);
      if (rows.length) setSuggested(rows);
      else Alert.alert('Not enough to go on yet', 'Suggestions use whole months of spending. Come back after your first full month, or set a limit yourself.');
    } catch (e) { Alert.alert('No suggestions', failureText(e)); }
    setLooking(false);
  };
  const open = (editing) => requireWrite('budget', () => setSheet({ editing }));

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const { income, budgeted, cats, spent, months, rolloverOn, unbudgetedSpent, hasSpending } = data;
  const total = cats.reduce((s, x) => s + x.limit, 0);
  const left = total - spent;
  const pctUsed = total > 0 ? (spent / total) * 100 : 0;
  const tone = left < 0 ? c('expense') : pctUsed > 80 ? c('warning') : c('primary');
  const period = mode === 'month' ? 'this month' : mode === 'year' ? `in ${label}` : 'in all';

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      <PeriodSelector />

      {!cats.length ? (
        <EmptyState mascot="categories" title="No budgets yet" message={hasSpending ? 'Set a monthly limit for the things you spend on, or let us suggest limits from what you usually spend.' : 'Give food, transport or fun a monthly limit, and see what is left as you spend.'} actionLabel="Set a budget" onAction={() => open(null)} />
      ) : (
        <Hero tone={tone}>
          <HeroAmount label={left < 0 ? `Over budget ${period}` : `Left in your budgets ${period}`} value={Math.abs(left)} format={m0} color={tone} />
          <View style={{ marginTop: 12 }}><ProgressBar value={pctUsed} color={tone} height={8} /></View>
          <Facts style={{ marginTop: 6 }} items={[
            { label: 'Spent', value: `${m0(spent)} of ${m0(total)}` },
            unbudgetedSpent > 0 && { label: 'Spent without a budget', value: m0(unbudgetedSpent) },
            income > 0 && { label: budgeted > income ? 'Budgets above your income' : 'Income not given a budget', value: m0(Math.abs(income - budgeted)), color: budgeted > income ? c('warning') : undefined },
          ]} />
          {months > 1 ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 4 }}>{`Monthly limits × ${months} months.`}</Text> : null}
        </Hero>
      )}

      {cats.length ? <SectionHeader title="By category" action={<LinkButton icon="plus" onPress={() => open(null)}>Add a budget</LinkButton>} /> : null}

      <FlowList resetKey={label} gap={12}>
        {cats.map((k) => {
          const pct = k.limit > 0 ? Math.round((k.spent / k.limit) * 100) : k.spent > 0 ? 100 : 0;
          const over = k.spent > k.limit;
          const color = over ? c('expense') : pct > 80 ? c('warning') : hsl(k.color);
          const rest = `${m0(Math.abs(k.limit - k.spent))} ${over ? 'over' : 'left'}`;
          const figure = <Text style={[numText(rest), bigText && { marginTop: 4 }, { fontSize: 15, color: over ? c('expense') : c('fg') }]}>{rest}</Text>;
          return (
            <Pressable key={k.id} onPress={() => open(k)} accessibilityRole="button" accessibilityLabel={`${k.name}, ${rest}, ${pct}% used`} accessibilityHint="Change this budget" style={({ pressed }) => [{ backgroundColor: c('surface'), borderWidth: 1, borderColor: over ? c('expense', 0.4) : c('border'), borderRadius: 14, padding: 14, gap: 10 }, pressed && { backgroundColor: c('surfaceHover') }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: hsl(k.color, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={k.icon} size={18} color={hsl(k.color)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{k.name}</Text>
                  <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{`${m0(k.spent)} of ${m0(k.limit)}`}</Text>
                  {bigText ? figure : null}
                </View>
                {bigText ? null : figure}
              </View>
              <ProgressBar value={pct} color={color} />
              {k.rollover ? (
                <Text style={{ fontSize: 13, fontFamily: ff.reg, color: k.rollover > 0 ? c('income') : c('warning') }}>{k.rollover > 0 ? `Includes ${m0(k.rollover)} left from earlier months` : `${m0(-k.rollover)} taken off for earlier overspending`}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </FlowList>

      {hasSpending || cats.length ? (
        <Button block variant="outline" icon="lightbulb" disabled={looking} onPress={suggest}>{looking ? 'Looking at your spending…' : 'Suggest budgets from my spending'}</Button>
      ) : null}

      {cats.length ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>Carry over what’s left</Text>
              <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>Money you don’t use is added to next month. Overspending is taken off.</Text>
            </View>
            <Toggle on={rolloverOn} label="Carry over what’s left" onPress={() => setBudgetRollover(!rolloverOn)} />
          </View>
        </Card>
      ) : null}

      <BudgetSheet open={!!sheet} editing={sheet?.editing || null} budgetedIds={cats.map((x) => x.id)} onClose={() => setSheet(null)} />
      <SuggestSheet rows={suggested} current={Object.fromEntries(cats.map((k) => [k.id, k.baseLimit]))} m0={m0} onClose={() => setSuggested(null)} />
    </View>
  );
}
