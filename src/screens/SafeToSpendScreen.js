import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { c, ff, num } from '../theme/tokens';
import { Card, Icon, Button } from '../components';
import { Hero, HeroAmount } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import Mascot from '../components/Mascot';
import { money } from '../lib/format';
import { formatDate } from '../lib/date';
import { useDashboardData } from '../hooks/useDashboardData';
import { useSettings } from '../contexts/SettingsContext';

/** Where each part is changed. */
const FIX = { liquid: 'accounts', income: 'upcoming', bills: 'upcoming', recurring: 'upcoming', cards: 'accounts', reserved: 'goals', goals: 'goals' };
const FIX_LABEL = { accounts: 'Open Accounts', upcoming: 'Open Upcoming', goals: 'Open Goals' };

function Line({ line, m, onNavigate }) {
  const [open, setOpen] = useState(false);
  const minus = line.sign < 0;
  const route = FIX[line.key];
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c('border', 0.6) }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${line.label}, ${minus ? 'minus' : 'plus'} ${m(line.amount)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 10 }}>
        <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{line.label}</Text>
        <Text style={[num(600), { fontSize: 15, color: minus ? c('fg') : c('income') }]}>{`${minus ? '-' : '+'}${m(line.amount)}`}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} color={c('fgMuted')} />
      </Pressable>
      {open ? (
        <View style={{ paddingBottom: 12, gap: 8 }}>
          {line.items.map((x, i) => (
            <View key={`${x.name}-${i}`} style={{ flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
              <Text style={{ flex: 1, fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>{[x.name, x.date ? formatDate(x.date) : null, x.note].filter(Boolean).join(' · ')}</Text>
              <Text style={[num(400), { fontSize: 13, lineHeight: 19, color: c('fgMuted') }]}>{m(x.amount)}</Text>
            </View>
          ))}
          {line.key === 'liquid' ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>Bank and cash accounts. Savings and investments are left out.</Text> : null}
          <Button size="sm" variant="secondary" onPress={() => onNavigate(route)}>{FIX_LABEL[route]}</Button>
        </View>
      ) : null}
    </View>
  );
}

/** The sum behind the big number on Home, line by line. */
export default function SafeToSpendScreen({ onNavigate }) {
  const { data, error, reload } = useDashboardData();
  const { settings } = useSettings();
  const m = (n) => money(n, { currency: settings.currency });
  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const a = data.available;
  const approx = data.multiCurrency ? '≈ ' : '';
  const tone = a.status === 'danger' ? c('expense') : a.status === 'caution' ? c('warning') : c('primary');
  const lines = a.lines.filter((l) => l.amount !== 0 || l.key === 'liquid');
  const missing = [!data.has?.pay && 'your pay', !data.has?.bill && 'your bills'].filter(Boolean);

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Hero tone={tone}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <HeroAmount label="Safe to Spend until the end of the month" value={a.availableToSpend} format={(n) => `${approx}${m(n)}`} color={tone} note={a.statusMessage} />
          </View>
          {a.status === 'danger' || a.status === 'caution' ? <Mascot name={a.status === 'danger' ? 'steady' : 'caution'} height={84} style={{ width: 84 }} /> : null}
        </View>
      </Hero>

      <Card title="The sum">
        {lines.map((l) => <Line key={l.key} line={l} m={m} onNavigate={onNavigate} />)}
        <View accessible style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, borderTopColor: c('fgMuted'), paddingTop: 14 }}>
          <Text style={{ flex: 1, fontSize: 15, fontFamily: ff.bold, color: c('fg') }}>Safe to Spend</Text>
          <Text style={[num(700), { fontSize: 15, color: tone }]}>{`${approx}${m(a.availableToSpend)}`}</Text>
        </View>
        {data.multiCurrency ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 10 }}>{`Other currencies are converted to ${settings.currency} at today’s rate.`}</Text> : null}
      </Card>

      {a.dailySafe > 0 ? (
        <Card title="Per day">
          <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fg') }}>
            {`${m(a.dailySafe)} a day for the ${a.daysRemaining} day${a.daysRemaining === 1 ? '' : 's'} left, counting today.`}
            {a.avgDailySpend > 0 ? ` Lately you spend about ${m(a.avgDailySpend)} a day on everyday things.` : ''}
          </Text>
        </Card>
      ) : null}

      {missing.length ? (
        <Card title="What’s missing">
          <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted'), marginBottom: 12 }}>{`Add ${missing.join(' and ')} and this number gets closer to the truth.`}</Text>
          <Button variant="outline" icon="plus" onPress={() => onNavigate('upcoming')}>Add in Upcoming</Button>
        </Card>
      ) : null}
    </View>
  );
}
