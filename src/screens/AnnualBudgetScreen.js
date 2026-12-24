import React, { useState, useRef } from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { c, hsl, ff, num } from '../theme/tokens';
import { Icon, PeriodPill, Card } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { money, moneyCompact } from '../lib/format';
import { monthName } from '../lib/date';
import { useAnnualBudget } from '../hooks/useAnnualBudget';
import { usePeriod } from '../contexts/PeriodContext';
import { useSettings } from '../contexts/SettingsContext';

/** Budgets month by month: what was spent in each, against its monthly limit. */
export default function AnnualBudgetScreen({ onNavigate }) {
  const now = new Date();
  const thisYear = now.getFullYear();
  const period = usePeriod();
  const [year, setYear] = useState(() => Math.min(period.year || thisYear, thisYear));
  const { data, error, reload } = useAnnualBudget(year);
  const { settings } = useSettings();
  const { width, fontScale } = useWindowDimensions();
  const scroller = useRef(null);
  const mc = (n) => moneyCompact(n, settings.currency);
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const { rows, expByMonth, incByMonth, totalYearIncome, totalYearExpenses } = data;
  const isNow = year === thisYear;
  const current = isNow ? now.getMonth() : 11;
  // Compare like with like: only the months someone was using the app, or the
  // empty ones before they joined would read as money saved.
  const used = expByMonth.findIndex((v, i) => v > 0 || incByMonth[i] > 0);
  const first = used < 0 ? current : Math.min(used, current);
  const limits = rows.reduce((s, r) => s + r.limit, 0) * (current - first + 1);
  const spent = rows.reduce((s, r) => s + r.months.slice(first, current + 1).reduce((a, b) => a + b, 0), 0);
  const left = limits - spent;

  // Both columns are drawn apart, so their heights grow together with the text.
  const grow = Math.min(fontScale || 1, 1.5);
  const nameW = 124; const room = width - 2 * 14 - nameW - 3;
  const cellW = Math.floor(room / Math.max(1, Math.floor(room / (62 * grow)))); // whole months, never half a one
  const headH = Math.round(38 * grow); const rowH = Math.round(60 * grow);
  const rule = { borderTopWidth: 1, borderTopColor: c('border') };
  const short = (v) => (v < 10000 ? m0(v) : mc(v)); // whole units while they fit
  const cell = (v, limit) => {
    if (!v) return { text: '·', color: c('fgMuted'), bg: 'transparent', note: 'nothing' };
    if (v > limit) return { text: short(v), color: c('expense'), bg: c('expense', 0.14), note: `${m0(v)}, over the limit` };
    if (v > limit * 0.8) return { text: short(v), color: c('warning'), bg: c('warning', 0.14), note: `${m0(v)}, close to the limit` };
    return { text: short(v), color: c('fg'), bg: 'transparent', note: m0(v) };
  };

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      <PeriodPill value={String(year)} onPrev={() => setYear(year - 1)} onNext={isNow ? undefined : () => setYear(year + 1)} onReset={isNow ? undefined : () => setYear(thisYear)} resetLabel="Back to this year" />

      {!rows.length ? (
        <EmptyState mascot="categories" title="No budgets to show" message="Set a monthly limit for a category, and each month of the year shows up here." actionLabel={onNavigate ? 'Set a budget' : undefined} onAction={onNavigate ? () => onNavigate('budget') : undefined} />
      ) : (
        <>
          <Hero tone={left < 0 ? c('expense') : c('primary')}>
            <HeroAmount label={`${left < 0 ? 'Over your budgets' : 'Under your budgets'} ${first > 0 ? `since ${monthName(first)}` : isNow ? 'so far this year' : `in ${year}`}`} value={Math.abs(left)} format={m0} color={left < 0 ? c('expense') : c('fg')} />
            <Facts style={{ marginTop: 8 }} items={[
              { label: 'Spent in budgets', value: `${m0(spent)} of ${m0(limits)}` },
              { label: 'All spending', value: m0(totalYearExpenses) },
              { label: 'Income', value: m0(totalYearIncome) },
            ]} />
          </Hero>

          <Card padded={false} style={{ overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ width: nameW, borderRightWidth: 1, borderRightColor: c('border') }}>
                <View style={{ height: headH, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: c('surfaceSecondary') }}>
                  <Text maxFontSizeMultiplier={1.5} style={{ fontSize: 13, fontFamily: ff.semi, color: c('fgMuted') }}>A month</Text>
                </View>
                {rows.map((r) => (
                  <View key={r.id} style={{ height: rowH, justifyContent: 'center', paddingHorizontal: 12, ...rule }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name={r.icon} size={14} color={hsl(r.color)} />
                      <Text numberOfLines={1} maxFontSizeMultiplier={1.5} style={{ flex: 1, fontSize: 13, fontFamily: ff.med, color: c('fg') }}>{r.name}</Text>
                    </View>
                    <Text maxFontSizeMultiplier={1.5} style={[num(500), { fontSize: 13, color: c('fgMuted'), marginTop: 2 }]}>{m0(r.limit)}</Text>
                  </View>
                ))}
                <View style={{ height: rowH, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: c('surfaceSecondary'), ...rule }}>
                  <Text maxFontSizeMultiplier={1.5} style={{ fontSize: 13, fontFamily: ff.semi, color: c('fg') }}>All spending</Text>
                </View>
              </View>
              <ScrollView ref={scroller} horizontal key={year} onContentSizeChange={() => scroller.current?.scrollTo({ x: Math.max(0, (current - 2) * cellW), animated: false })}>
                {Array.from({ length: 12 }, (_, i) => (
                  <View key={i} style={{ width: cellW }}>
                    <View style={{ height: headH, alignItems: 'center', justifyContent: 'center', backgroundColor: c('surfaceSecondary') }}>
                      <Text maxFontSizeMultiplier={1.5} style={{ fontSize: 13, fontFamily: ff.semi, color: isNow && i === current ? c('primary') : c('fgMuted') }}>{monthName(i, { short: true })}</Text>
                    </View>
                    {rows.map((r) => {
                      const x = cell(r.months[i], r.limit);
                      return (
                        <View key={r.id} accessible accessibilityLabel={`${r.name}, ${monthName(i)}: ${x.note}`} style={{ height: rowH, alignItems: 'center', justifyContent: 'center', backgroundColor: x.bg, ...rule }}>
                          <Text maxFontSizeMultiplier={1.5} style={[num(600), { fontSize: 13, color: x.color }]}>{x.text}</Text>
                        </View>
                      );
                    })}
                    <View accessible accessibilityLabel={`All spending, ${monthName(i)}: ${m0(expByMonth[i])}`} style={{ height: rowH, alignItems: 'center', justifyContent: 'center', backgroundColor: c('surfaceSecondary'), ...rule }}>
                      <Text maxFontSizeMultiplier={1.5} style={[num(600), { fontSize: 13, color: c('fg') }]}>{expByMonth[i] ? short(expByMonth[i]) : '·'}</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
            {[['warning', 'Close to the limit'], ['expense', 'Over the limit']].map(([tone, label]) => (
              <View key={tone} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: c(tone) }} />
                <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>{label}</Text>
              </View>
            ))}
          </View>
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>Uses the limits you have today for every month.</Text>
        </>
      )}
    </View>
  );
}
