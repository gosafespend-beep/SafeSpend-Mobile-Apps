import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { FlowList } from '../components/motion';
import { PaidTick, PaidWash } from '../components/PaidTick';
import { c, ff, num } from '../theme/tokens';
import { Card, PeriodPill, Icon, Button, SectionHeader, LinkButton, ListRow, MenuButton } from '../components';
import { Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import RepeatSheet from '../sheets/RepeatSheet';
import { money } from '../lib/format';
import { formatDate, dayLabel, leadingBlanks, weekdayLabels, toLocalISODate } from '../lib/date';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { nextDueFromToday } from '../lib/recurring';
import { splitByDone } from '../lib/billSchedule';
import { confirmDelete, tryWrite } from '../lib/confirm';
import { useGone, without } from '../lib/gone';
import { useBigText } from '../hooks/useBigText';
import { useUpcoming } from '../hooks/useUpcoming';
import { useAccounts } from '../hooks/useAccounts';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useToast } from '../contexts/ToastContext';
import { haptics } from '../lib/haptics';

const EVERY = { daily: 'every day', weekly: 'every week', biweekly: 'every 2 weeks', monthly: 'every month', yearly: 'every year' };

const dotColor = (i) => (i.state === 'overdue' ? c('expense') : i.state === 'paid' || i.state === 'recorded' ? c('fgMuted') : i.income ? c('income') : c('warning'));

function describe(i) {
  if (i.kind === 'bill') {
    if (i.state === 'paid') return i.source.paidDate ? `Paid ${formatDate(i.source.paidDate)}` : 'Paid';
    if (i.state === 'overdue') return `${-i.daysLeft} day${i.daysLeft === -1 ? '' : 's'} late`;
    return i.daysLeft === 0 ? 'Due today' : 'You pay this';
  }
  if (i.kind === 'recorded') return 'Recorded for you';
  return i.income ? `Arrives ${EVERY[i.source.frequency] || ''}`.trim() : `Goes out ${EVERY[i.source.frequency] || ''}`.trim();
}

function MonthGrid({ year, month, items, selected, onSelect }) {
  const byDay = {};
  items.forEach((i) => { (byDay[i.date] = byDay[i.date] || []).push(i); });
  const cells = [...Array(leadingBlanks(year, month)).fill(null), ...Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const today = toLocalISODate();
  return (
    <Card>
      <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {weekdayLabels(1).map((w, i) => <Text key={i} maxFontSizeMultiplier={1.3} style={{ flex: 1, fontSize: 11, fontFamily: ff.semi, color: c('fgMuted'), textAlign: 'center', paddingBottom: 4 }}>{w}</Text>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={{ flex: 1, height: 44 }} />;
            const iso = toLocalISODate(new Date(year, month, d));
            const list = byDay[iso] || [];
            const on = selected === iso;
            return (
              <Pressable
                key={i} disabled={!list.length} onPress={() => onSelect(on ? null : iso)}
                accessible={!!list.length} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={[formatDate(iso), ...list.map((x) => x.name)].join(', ')}
                style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: iso === today ? c('primary') : 'transparent', backgroundColor: on ? c('primary', 0.18) : 'transparent' }}
              >
                <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 13, fontFamily: list.length ? ff.semi : ff.reg, color: list.length ? c('fg') : c('fgMuted') }}>{d}</Text>
                <View style={{ flexDirection: 'row', gap: 3, height: 6, marginTop: 2 }}>
                  {list.slice(0, 3).map((x) => <View key={x.key} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dotColor(x) }} />)}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

/** One bill, repeating payment or pay. Bills get a tick box: it is the thing
 *  people come here to do. */
function Row({ item: saved, ticked, amount, last, onTick, onMenu }) {
  const item = ticked === undefined ? saved : { ...saved, state: ticked ? 'paid' : saved.daysLeft < 0 ? 'overdue' : 'due' };
  const bill = item.kind === 'bill';
  const paid = item.state === 'paid';
  const late = item.state === 'overdue';
  const bigText = useBigText();
  const figure = <Text style={[num(600), bigText && { marginTop: 4 }, { fontSize: 15, color: item.income ? c('income') : c('fg') }]}>{`${item.income ? '+' : ''}${amount}`}</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c('border', 0.5) }}>
      {bill ? <PaidWash paid={paid} /> : null}
      {bill ? (
        <Pressable onPress={onTick} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: paid }} accessibilityLabel={`${item.name} paid`} style={{ width: 38, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <PaidTick paid={paid} late={late} />
        </Pressable>
      ) : (
        <View style={{ width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: item.income ? c('income', 0.15) : c('surfaceSecondary') }}>
          <Icon name={item.income ? 'banknote' : 'repeat'} size={17} color={item.income ? c('income') : c('fgMuted')} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{item.name}</Text>
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: late ? c('expense') : c('fgMuted'), marginTop: 2 }}>{describe(item)}</Text>
        {bigText ? figure : null}
      </View>
      {bigText ? null : figure}
      <MenuButton onPress={onMenu} label={`Options for ${item.name}`} />
    </View>
  );
}

/** Bills, repeating payments, pay and possible subscriptions, for one month. */
export default function UpcomingScreen({ onOpenTxn }) {
  const now = new Date();
  const [at, setAt] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const { data, error, reload, markPaid, undoPaid } = useUpcoming(at.year, at.month);
  const { data: acctData } = useAccounts();
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const { show } = useToast();
  const [day, setDay] = useState(null);
  const [sheet, setSheet] = useState(null); // { editing } | { initial }
  const [menu, setMenu] = useState(null);
  const [paying, setPaying] = useState(null);
  const gone = useGone();
  // Shown as paid (or not) from the tap; the saved state takes over when it arrives.
  const [ticked, setTicked] = useState(() => new Map());
  // By date as well: next month's copy of the bill is a separate thing to pay.
  const tickId = (bill) => `${bill.id}|${bill.date}`;
  const tickOn = (bill, on) => setTicked((prev) => { const n = new Map(prev); if (on === undefined) n.delete(tickId(bill)); else n.set(tickId(bill), on); return n; });
  useEffect(() => {
    setTicked((prev) => {
      const waiting = [...prev].filter(([id, on]) => (data?.items || []).some((i) => i.kind === 'bill' && tickId(i.source) === id && (i.state === 'paid') !== on));
      return waiting.length === prev.size ? prev : new Map(waiting);
    });
  }, [data]);

  const m = (n) => money(n, { currency: settings.currency });
  const native = (i) => money(i.nativeAmount, { currency: i.currency || settings.currency });
  const accounts = (acctData?.accounts || []).filter((a) => a.isActive);
  const isNow = at.year === now.getFullYear() && at.month === now.getMonth();
  const move = (by) => { setDay(null); setAt((p) => { const d = new Date(p.year, p.month + by, 1); return { year: d.getFullYear(), month: d.getMonth() }; }); };

  const { days, behind } = useMemo(
    () => splitByDone((data?.items || []).filter((i) => (!day || i.date === day) && !gone.has(i.source?.id)), day ? null : toLocalISODate()),
    [data, day, gone],
  );

  const paused = without(data?.paused || [], gone);
  // Another month or day is another list, and should not animate as a change.
  const listId = `${data?.items?.[0]?.date?.slice(0, 7)}|${day}`;

  const pay = async (bill, accountId) => {
    let undo = null;
    haptics.impact();
    tickOn(bill, true);
    const ok = await tryWrite(async () => { undo = await markPaid(bill, accountId); }, 'Not marked as paid');
    if (!ok) tickOn(bill);
    if (ok && undo) show(`${bill.name} marked as paid`, { action: 'Undo', onAction: () => unpay(bill, undo, 'Not undone') });
  };
  const unpay = async (bill, run, title) => {
    tickOn(bill, false);
    if (!(await tryWrite(run, title))) tickOn(bill);
  };
  // Paying records an expense, so ask which account only when there is a choice.
  const tick = (i) => {
    if (ticked.has(tickId(i.source))) return; // still saving
    if (i.state === 'paid') { unpay(i.source, () => undoPaid(i.source), 'Not changed'); return; }
    if (!requireWrite('mark_paid')) return;
    if (accounts.length > 1) setPaying(i); else pay(i.source);
  };

  const add = (initial = null) => requireWrite('add_repeat', () => setSheet({ initial }));
  const edit = (kind, source) => requireWrite('edit_repeat', () => setSheet({ editing: { kind, source } }));
  const removeBill = (b) => confirmDelete({
    id: b.id, title: `Delete ${b.name}?`, message: 'It stops appearing here. Payments you already recorded stay in Activity.',
    run: () => mustSucceed(supabase.from('bills').update({ is_active: false }).eq('id', b.id)),
  });
  const removeRule = (r) => confirmDelete({
    id: r.id, title: `Delete ${r.name}?`, message: 'It stops repeating. What was already recorded stays in Activity.',
    run: () => mustSucceed(supabase.from('recurring_transactions').delete().eq('id', r.id)),
  });
  const setPaused = (r, change) => tryWrite(() => mustSucceed(supabase.from('recurring_transactions').update(change).eq('id', r.id)));
  // The row moves to the bottom of the screen, so say what happened to it.
  const pause = async (r) => {
    const ok = await setPaused(r, r.isActive ? { is_active: false } : { is_active: true, next_due: nextDueFromToday(r.nextDue, r.frequency) });
    if (ok) show(r.isActive ? `${r.name} paused` : `${r.name} is running again`, { action: 'Undo', onAction: () => setPaused(r, { is_active: r.isActive, next_due: r.nextDue }) });
  };

  const optionsFor = (i) => {
    if (!i) return [];
    if (i.kind === 'recorded') return [{ label: 'Open', icon: 'receipt', onPress: () => onOpenTxn(i.source) }];
    if (i.kind === 'bill') {
      return [
        { label: i.state === 'paid' ? 'Mark as not paid' : 'Mark as paid', icon: i.state === 'paid' ? 'x' : 'check', onPress: () => tick(i) },
        { label: 'Edit', icon: 'pencil', onPress: () => edit('bill', i.source) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => removeBill(i.source) },
      ];
    }
    return [
      { label: 'Edit', icon: 'pencil', onPress: () => edit('rule', i.source) },
      { label: i.source.isActive ? 'Pause' : 'Resume', icon: i.source.isActive ? 'clock' : 'refresh', onPress: () => pause(i.source) },
      { label: 'Delete', icon: 'trash', destructive: true, onPress: () => removeRule(i.source) },
    ];
  };

  const title = formatDate(new Date(at.year, at.month, 1), 'monthLong');
  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      <PeriodPill value={title} onPrev={() => move(-1)} onNext={() => move(1)} onReset={isNow ? null : () => { setDay(null); setAt({ year: now.getFullYear(), month: now.getMonth() }); }} resetLabel="This month" />

      {!data ? (error ? <ErrorState onRetry={reload} /> : <View style={{ margin: -14 }}><ScreenSkeleton rows={4} /></View>) : !data.anything && !data.items.length ? (
        <EmptyState
          mascot="calendar"
          title="Nothing coming up"
          message="Add your rent, subscriptions and pay. They count towards Safe to Spend before they happen."
          actionLabel="Add something that repeats"
          onAction={() => add()}
        />
      ) : (
        <>
          <Card>
            <Facts items={[
              { label: 'Still to pay', value: m(data.toPay) },
              { label: 'Still to arrive', value: m(data.toArrive), color: data.toArrive > 0 ? c('income') : undefined },
            ]} />
          </Card>
          <MonthGrid year={at.year} month={at.month} items={data.items} selected={day} onSelect={setDay} />
          <Button block variant="outline" icon="plus" onPress={() => add()}>Add something that repeats</Button>

          {day ? <LinkButton onPress={() => setDay(null)}>Show the whole month</LinkButton> : null}
          {!days.length && !behind.length ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', paddingVertical: 16 }}>{`Nothing in ${title}.`}</Text> : null}
          <FlowList resetKey={listId} gap={12}>
            {[...days, ...behind].map(([date, list], at) => (
              <View key={`${at < days.length ? 'next' : 'done'}${date}`}>
                {days.length && at === days.length ? <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg'), marginTop: 12, marginBottom: 6, paddingHorizontal: 4 }}>Already done</Text> : null}
                <SectionHeader title={dayLabel(date)} />
                <Card padded={false}>
                  <FlowList resetKey={listId}>
                    {list.map((i, n) => <Row key={i.key} item={i} ticked={i.kind === 'bill' ? ticked.get(tickId(i.source)) : undefined} amount={native(i)} last={n === list.length - 1} onTick={() => tick(i)} onMenu={() => setMenu(i)} />)}
        
          </FlowList>
              </Card>
            </View>
          ))}
          </FlowList>

          {paused.length ? (
            <View>
              <SectionHeader title="Paused" />
              <Card padded={false}>
                {paused.map((r, n) => (
                  <ListRow key={r.id} icon="clock" title={r.name} subtitle="Not counted while paused" right={money(r.amount, { currency: r.currency })} last={n === paused.length - 1} menu={() => setMenu({ kind: 'rule', name: r.name, source: r })} />
                ))}
              </Card>
            </View>
          ) : null}
        </>
      )}

      {data?.possible.length ? (
        <View>
          <SectionHeader title="Could be subscriptions" />
          <Card>
            <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginBottom: 6 }}>You paid these about once a month. Track one and it counts before it is charged.</Text>
            {data.possible.map((s) => (
              <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c('border', 0.5) }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{s.name}</Text>
                  <Text style={{ fontSize: 13, fontFamily: ff.reg, color: s.priceHike ? c('warning') : c('fgMuted'), marginTop: 2 }}>
                    {s.priceHike ? `${native(s)} · up ${s.priceHike.pct}% since you started` : `${native(s)} · last on ${formatDate(s.lastDate)}`}
                  </Text>
                </View>
                <Button size="sm" variant="secondary" accessibilityHint={`Adds ${s.name} to Upcoming`} onPress={() => add({ how: 'rule', type: 'expense', name: s.name, nativeAmount: s.nativeAmount, currency: s.currency, category: s.category, accountId: s.accountId, date: nextMonthly(s.lastDate) })}>Track</Button>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <RepeatSheet open={!!sheet} editing={sheet?.editing || null} initial={sheet?.initial || null} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.name} onClose={() => setMenu(null)} options={optionsFor(menu)} />
      <ActionSheet
        open={!!paying} title={`Pay ${paying?.name || ''} from`} subtitle={paying ? native(paying) : undefined} onClose={() => setPaying(null)}
        options={accounts.map((a) => ({ label: a.name, value: `${money(a.balance, { currency: a.currency })}${a.credit ? ' owed' : ''}`, icon: a.icon, onPress: () => pay(paying.source, a.id) }))}
      />
    </View>
  );
}

/** The next monthly date after the last one seen, from today on. */
function nextMonthly(lastDate) {
  const [y, mo, d] = lastDate.split('-').map(Number);
  const today = toLocalISODate();
  for (let i = 1; i < 60; i++) {
    const end = new Date(y, mo - 1 + i + 1, 0).getDate();
    const iso = toLocalISODate(new Date(y, mo - 1 + i, Math.min(d, end)));
    if (iso >= today) return iso;
  }
  return today;
}
