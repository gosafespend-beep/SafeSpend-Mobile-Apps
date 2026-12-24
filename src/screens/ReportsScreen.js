import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, BackHandler, Alert } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { c, ff, num } from '../theme/tokens';
import { Card, ProgressBar, Icon, RingProgress, ListRow, LinkButton, SectionHeader } from '../components';
import { Facts } from '../components/Hero';
import { GroupedBars, LineChart, HBars, SplitBar, Legend, ChartGhost } from '../components/charts';
import { PeriodSelector } from '../components/PeriodSelector';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money } from '../lib/format';
import { formatDate } from '../lib/date';
import { computeHealthScore, healthInputs } from '../lib/healthScore';
import { useAnalytics } from '../hooks/useAnalytics';
import { useSettings } from '../contexts/SettingsContext';
import CategoryDrilldownSheet from '../sheets/CategoryDrilldownSheet';

const TOPICS = [
  { id: 'spending', label: 'Spending', icon: 'shopping', sub: 'Categories, places and days' },
  { id: 'cashflow', label: 'In and out', icon: 'arrowUpDown', sub: 'Month by month' },
  { id: 'income', label: 'Income', icon: 'banknote', sub: 'Where it comes from' },
  { id: 'needswants', label: 'Needs and wants', icon: 'scale', sub: 'What you could live without' },
  { id: 'networth', label: 'Net worth', icon: 'trendingUp', sub: 'Owned minus owed' },
  { id: 'debt', label: 'Debts', icon: 'creditCard', sub: 'What is left, and when it ends' },
  { id: 'goals', label: 'Goals', icon: 'target', sub: 'How far along you are' },
  { id: 'forecast', label: 'The next six months', icon: 'barChart', sub: 'If things go on as they are' },
];

/**
 * One chart: a title, a line on what it covers, the picture, and the same
 * figures as plain rows on request. Sharing sends the card as an image.
 */
function Report({ title, note, table, children }) {
  const shot = useRef(null);
  const [asRows, setAsRows] = useState(false);
  const share = async () => {
    try {
      const uri = await captureRef(shot, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title });
    } catch { Alert.alert('Not shared', 'The picture could not be made. Please try again.'); }
  };
  return (
    <View ref={shot} collapsable={false} style={{ backgroundColor: c('bg') }}>
      <Card title={title} action={(
        <Pressable onPress={share} hitSlop={14} accessibilityRole="button" accessibilityLabel={`Share ${title}`} style={({ pressed }) => pressed && { opacity: 0.6 }}><Icon name="share" size={18} color={c('fgMuted')} /></Pressable>
      )}>
        {note ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{note}</Text> : null}
        <View style={{ marginTop: 12 }}>
          {asRows && table ? <Facts items={table.map(([label, value]) => ({ label, value }))} /> : children}
        </View>
        {table && table.length ? <View style={{ alignSelf: 'flex-start', marginTop: 12 }}><LinkButton onPress={() => setAsRows(!asRows)}>{asRows ? 'Show the chart' : 'Show the numbers'}</LinkButton></View> : null}
      </Card>
    </View>
  );
}

/** Name, two amounts and a bar: budgets and goals. */
function Meter({ label, value, pct, color }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontFamily: ff.reg, color: c('fg') }}>{label}</Text>
        <Text style={[num(600), { fontSize: 13, color: c('fgMuted') }]}>{value}</Text>
      </View>
      <ProgressBar value={pct} color={color} height={8} />
    </View>
  );
}

/** One number for how things stand now, and what it is made of. */
function HealthCard({ health }) {
  const hs = computeHealthScore(healthInputs(health));
  if (hs.insufficient) {
    return (
      <Card title="How you’re doing">
        <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 4 }}>After your first full month here, you’ll see a score made from your savings, debts, budgets and spending.</Text>
      </Card>
    );
  }
  const tone = (n) => (n >= 70 ? c('income') : n >= 45 ? c('warning') : c('expense'));
  return (
    <Card title="How you’re doing">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8, marginBottom: 6 }}>
        <RingProgress percentage={hs.score} size={76} strokeWidth={7} color={tone(hs.score)}>
          <Text maxFontSizeMultiplier={1.2} style={[num(700), { fontSize: 22, color: c('fg') }]}>{hs.score}</Text>
        </RingProgress>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{hs.label}</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>Out of 100, from your last six months.</Text>
        </View>
      </View>
      {hs.factors.map((f) => (
        <View key={f.key} accessible accessibilityLabel={`${f.label}: ${f.detail}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderTopColor: c('border') }}>
          <Icon name={f.score == null ? 'info' : f.score >= 70 ? 'check' : 'alertTriangle'} size={16} color={f.score == null ? c('fgMuted') : tone(f.score)} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{f.label}</Text>
            <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>{f.detail}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const series = (monthly, key) => monthly.map((x) => ({ label: x.label, value: x[key] }));
const active = (list) => list.filter((x) => x.value).length > 1;

function Topic({ id, data, m0, onCategory }) {
  const pct = (v) => `${Math.round(v)}%`;
  const rows = (list, f = m0) => list.map((x) => [x.label, f(x.value)]);
  const line = (title, note, list, color, f = m0, empty = 'This needs at least two months of entries.') => (
    <Report title={title} note={note} table={active(list) ? rows(list, f) : null}>
      {active(list) ? <LineChart data={list} color={color} format={f} /> : <ChartGhost message={empty} />}
    </Report>
  );
  const bars = (title, note, list, empty, onPress) => (
    <Report title={title} note={note}>{list.length ? <HBars data={list} format={m0} onPress={onPress} /> : <ChartGhost message={empty} />}</Report>
  );
  const none = 'Nothing spent in this period.';
  const f = data.forecast;

  if (id === 'spending') {
    const top = data.categories.slice(0, 10).map((x) => ({ label: x.name, value: x.value, color: x.color }));
    return (
      <>
        {bars('Categories', top.length ? `${m0(data.totalExpense)} in all. Tap one to see what is in it.` : null, top, none, (d) => onCategory(d.label))}
        <Report title="Against your budgets" note={data.periodMonths > 1 ? `Monthly limits × ${data.periodMonths} months.` : null}>
          {data.budgetVsActual.length ? <View style={{ gap: 14 }}>{data.budgetVsActual.map((b) => <Meter key={b.label} label={b.label} value={`${m0(b.actual)} of ${m0(b.limit)}`} pct={b.pct} color={b.color} />)}</View> : <ChartGhost message="Set a budget to compare it here." />}
        </Report>
        {data.totalExpense > 0 && bars('Where you spent', 'By what you wrote in the note, or the category.', data.merchants.map((x) => ({ ...x, color: c('primary') })), none)}
        {data.totalExpense > 0 && bars('Days of the week', null, data.weekday.map((x) => ({ ...x, color: c('primary') })), none)}
        {line('Month by month', null, series(data.monthly, 'expense'), c('primary'))}
      </>
    );
  }
  if (id === 'cashflow') {
    const pair = [{ key: 'income', label: 'In', color: c('primary') }, { key: 'expense', label: 'Out', color: c('warning') }];
    const some = data.monthly.some((x) => x.income || x.expense);
    return (
      <>
        <Report title="In and out" table={some ? data.monthly.map((x) => [x.label, `${m0(x.income)} in, ${m0(x.expense)} out`]) : null}>
          {some ? <GroupedBars data={data.monthly} series={pair} format={m0} /> : <ChartGhost />}
        </Report>
        {line('What was left each month', 'Below the line, more went out than came in.', series(data.monthly, 'net'), c('primary'))}
        {line('Share of income you kept', null, series(data.monthly, 'savingsRate'), c('primary'), pct)}
        {line('Added up', 'What you kept since the first month shown.', data.cumulative, c('primary'))}
      </>
    );
  }
  if (id === 'income') {
    return (
      <>
        {bars('Sources', data.totalIncome > 0 ? `${m0(data.totalIncome)} in all.` : null, data.incomeBySource.map((x) => ({ ...x, color: c('primary') })), 'No income in this period.')}
        {line('Month by month', null, series(data.monthly, 'income'), c('primary'))}
      </>
    );
  }
  if (id === 'needswants') {
    const kinds = [{ label: 'Needs', color: c('primary') }, { label: 'Wants', color: c('warning') }];
    const total = data.needs + data.wants;
    const inc = data.totalIncome;
    const some = data.needsWantsMonthly.some((x) => x.needs || x.wants);
    return (
      <>
        <Report title="The split" note="You choose which categories are needs, under Categories.">
          {total > 0 ? (
            <>
              <SplitBar parts={kinds.map((k, i) => ({ ...k, value: i ? data.wants : data.needs }))} />
              <Facts style={{ marginTop: 6 }} items={kinds.map((k, i) => { const v = i ? data.wants : data.needs; return { label: k.label, value: `${m0(v)} (${pct((v / total) * 100)})` }; })} />
              <View style={{ marginTop: 6, marginBottom: -10 }}><Legend items={kinds} /></View>
            </>
          ) : <ChartGhost message={none} />}
        </Report>
        <Report title="Month by month" table={some ? data.needsWantsMonthly.map((x) => [x.label, `${m0(x.needs)} needs, ${m0(x.wants)} wants`]) : null}>
          {some ? <GroupedBars data={data.needsWantsMonthly} series={[{ key: 'needs', ...kinds[0] }, { key: 'wants', ...kinds[1] }]} format={m0} /> : <ChartGhost />}
        </Report>
        <Report title="The 50/30/20 rule" note="A common guide: half your income for needs, 30% for wants, 20% kept.">
          {inc > 0 ? <Facts items={[
            { label: 'Needs, around 50%', value: pct((data.needs / inc) * 100) },
            { label: 'Wants, around 30%', value: pct((data.wants / inc) * 100) },
            { label: 'Kept, around 20%', value: pct(((inc - total) / inc) * 100) },
          ]} /> : <ChartGhost message="Add your income to compare it with the rule." />}
        </Report>
      </>
    );
  }
  if (id === 'networth') {
    return (
      <>
        <Report title="Now"><Facts items={[{ label: 'You own', value: m0(data.totalAssets) }, { label: 'You owe', value: m0(data.totalLiabilities) }, { label: 'Net worth', value: m0(data.netWorth) }]} /></Report>
        {line('Month by month', 'Worked back from today, using what came in and went out.', data.nwTrend, c('primary'))}
        <Report title="Your accounts">{data.accountsList.length ? <Facts items={data.accountsList.map((a) => ({ label: a.label, value: m0(a.value) }))} /> : <ChartGhost message="No accounts yet." />}</Report>
      </>
    );
  }
  if (id === 'debt') {
    if (!data.debts.length) return <Report title="Debts"><ChartGhost message="No debts added. Add one under More to follow it here." /></Report>;
    return (
      <>
        <Report title="Left to pay"><View style={{ gap: 14 }}>{data.debts.map((d, i) => <Meter key={`${d.name}-${i}`} label={d.name} value={`${m0(d.current)} of ${m0(d.starting)}`} pct={d.starting > 0 ? ((d.starting - d.current) / d.starting) * 100 : 0} color={c('primary')} />)}</View></Report>
        {line('The next year', 'With minimum payments and interest. A payment freed up goes to the debt with the highest interest.', data.debtPayoff, c('primary'), m0, 'Everything here is paid off.')}
      </>
    );
  }
  if (id === 'goals') {
    if (!data.goals.length) return <Report title="Goals"><ChartGhost message="No goals yet. Set one under More to follow it here." /></Report>;
    return (
      <>
        <Report title="Progress" note={`${m0(data.goalSaved)} of ${m0(data.goalTarget)} in all.`}><View style={{ gap: 14 }}>{data.goals.map((g, i) => <Meter key={`${g.name}-${i}`} label={g.name} value={`${m0(g.current)} of ${m0(g.target)}`} pct={g.pct} color={c('primary')} />)}</View></Report>
        {line('Added each month', null, data.goalContribMonthly, c('primary'), m0, 'This needs money added in at least two months.')}
      </>
    );
  }
  const known = f.basis === 'history' || f.hasRecurring || f.monthlyBills > 0;
  return (
    <>
      <Report title="What you could have" note={!known ? null : f.basis === 'history' ? 'Your spending money, if the coming months look like the last ones.' : 'From your regular pay and bills only. It gets better after two full months.'} table={known ? rows(f.series) : null}>
        {!known ? <ChartGhost message="Add your pay and bills, or keep logging for two months, to see ahead." /> : (
          <>
            {f.lowBalanceMonth != null ? (
              <View style={{ flexDirection: 'row', gap: 10, padding: 12, marginBottom: 12, borderRadius: 10, backgroundColor: c('expense', 0.1) }}>
                <Icon name="alertTriangle" size={18} color={c('expense')} />
                <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fg') }}>{`Your money would run out in about ${f.lowBalanceMonth} month${f.lowBalanceMonth === 1 ? '' : 's'}.`}</Text>
              </View>
            ) : null}
            <LineChart data={f.series} color={c('primary')} format={m0} />
          </>
        )}
      </Report>
      <Report title="Every month"><Facts items={[
        { label: 'Regular income', value: m0(f.monthlyIncome) },
        { label: 'Regular payments', value: m0(f.monthlyExpense) },
        { label: 'Bills', value: m0(f.monthlyBills) },
        { label: 'Left after those', value: m0(f.recurringNet), color: f.recurringNet < 0 ? c('expense') : undefined },
      ]} /></Report>
      <Report title="Bills still due this month">{data.upcomingBills.length ? <Facts items={data.upcomingBills.map((b) => ({ label: `${b.name}, ${formatDate(b.date)}`, value: m0(b.amount) }))} /> : <ChartGhost message="No bills left this month." />}</Report>
    </>
  );
}

export default function ReportsScreen() {
  const { settings } = useSettings();
  const { data, error, reload } = useAnalytics();
  const [topic, setTopic] = useState(null);
  const [category, setCategory] = useState(null);
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });

  // The phone's back button closes the topic before it leaves the tab.
  useEffect(() => {
    if (!topic) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setTopic(null); return true; });
    return () => sub.remove();
  }, [topic]);

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const t = TOPICS.find((x) => x.id === topic);
  // The value each topic leads with, so the list already answers the question.
  const lead = {
    spending: m0(data.totalExpense), cashflow: `${m0(data.net)} kept`, income: m0(data.totalIncome),
    networth: m0(data.netWorth), debt: data.debts.length ? m0(data.debtTotal) : '', goals: data.goals.length ? m0(data.goalSaved) : '',
  };
  if (data.net < 0) lead.cashflow = `${m0(-data.net)} short`;
  // These describe today, so choosing a period would change nothing.
  const timeless = ['debt', 'forecast'].includes(topic);

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      {t ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => setTopic(null)} accessibilityRole="button" accessibilityLabel="Back to all reports" style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c('surfaceSecondary') }, pressed && { opacity: 0.6 }]}><Icon name="chevronLeft" size={20} color={c('fg')} /></Pressable>
          <Text accessibilityRole="header" style={{ flex: 1, fontSize: 17, fontFamily: ff.bold, color: c('fg') }}>{t.label}</Text>
        </View>
      ) : null}
      {timeless ? null : <PeriodSelector />}
      {data.multiCurrency ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>{`Converted to ${data.displayCurrency} at today’s rate.`}</Text> : null}

      {t ? <Topic id={t.id} data={data} m0={m0} onCategory={setCategory} /> : (
        <>
          <Card padded={false}>
            {TOPICS.map((x, i) => <ListRow key={x.id} icon={x.icon} iconColor={c('primary')} title={x.label} subtitle={x.sub} right={lead[x.id] || undefined} onPress={() => setTopic(x.id)} last={i === TOPICS.length - 1} />)}
          </Card>
          <SectionHeader title="Right now" />
          <HealthCard health={data.health} />
        </>
      )}
      <CategoryDrilldownSheet open={!!category} category={category} onClose={() => setCategory(null)} />
    </View>
  );
}
