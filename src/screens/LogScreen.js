import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { View, Text, Pressable, ScrollView, Alert, AppState, RefreshControl } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import { Swipeable } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { c, alpha, hsl, ff, num, R } from '../theme/tokens';
import { Icon, MenuButton } from '../components';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { failureText } from '../lib/confirm';
import { onFabScroll } from '../lib/fabScroll';
import { useTransactions } from '../hooks/useTransactions';
import { PeriodSelector } from '../components/PeriodSelector';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import { useSettings } from '../contexts/SettingsContext';
import { usePeriod } from '../contexts/PeriodContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useToast, UNDO_MS } from '../contexts/ToastContext';
import TransactionEditSheet from '../sheets/TransactionEditSheet';
import { bumpRefresh } from '../contexts/RefreshContext';
import { FlowItem } from '../components/motion';
import { useBigText } from '../hooks/useBigText';

const CHIPS = [['All', 'Everything'], ['Expenses', 'Money out'], ['Income', 'Money in']];
const ACTION_W = 72;

/** Swipe action button behind a row. */
function RowAction({ icon, label, color, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ width: ACTION_W, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: pressed ? alpha(color, 0.85) : color }]}
    >
      <Icon name={icon} size={17} color={c('onPrimary')} stroke={2.2} />
      <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 13, fontFamily: ff.med, color: c('onPrimary') }}>{label}</Text>
    </Pressable>
  );
}

/**
 * What a swipe uncovers. Every row has one and hardly any are ever seen, so the
 * buttons are only made once a swipe starts; until then it just holds the space.
 */
const SwipeActions = React.forwardRef(function SwipeActions({ id, first, last, onEdit, onDelete }, ref) {
  const [ready, setReady] = useState(null); // the id it was opened for; rows are reused
  React.useImperativeHandle(ref, () => ({ prepare: () => setReady(id) }), [id]);
  return (
    <View style={{ width: ACTION_W * 2 + R.card, paddingLeft: R.card, backgroundColor: ready === id ? c('primary') : undefined, flexDirection: 'row', borderTopRightRadius: first ? R.card : 0, borderBottomRightRadius: last ? R.card : 0, overflow: 'hidden', marginLeft: -R.card }}>
      {ready === id ? <RowAction icon="pencil" label="Edit" color={c('primary')} onPress={onEdit} /> : null}
      {ready === id ? <RowAction icon="trash" label="Delete" color={c('expense')} onPress={onDelete} /> : null}
    </View>
  );
});

export default function LogScreen({ onOpenTxn, onSearch }) {
  const [filter, setFilter] = useState('All');
  const list = useRef(null);
  const toTop = useRef({ scrollToTop: () => list.current?.scrollToOffset({ offset: 0, animated: true }) });
  useScrollToTop(toTop);
  const { days, error, reload, loaded, empty } = useTransactions(filter);
  const { mode, label: periodLabel, isCurrent } = usePeriod();
  const { requireWrite } = useEntitlement();
  const { settings } = useSettings();
  const bigText = useBigText();
  const { show } = useToast();
  const m = (n, sign) => money(n, { currency: settings.currency, sign });
  const [menuTxn, setMenuTxn] = useState(null);
  const mt = (t) => money(t.amount, { currency: t.currency || settings.currency }); // per-row native currency

  const [editTxn, setEditTxn] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const [foldingIds, setFoldingIds] = useState(() => new Set()); // deleted, and still closing up
  const seen = useRef({ list: null, ids: new Set() }); // what this list showed last, to tell new rows apart
  const pendingRef = useRef(new Map()); // id → { timer, txn }
  const rowRefs = useRef(new Map()); // id → Swipeable
  const actionRefs = useRef(new Map());

  // Actually delete a soft-deleted row in the DB once its undo window closes.
  const commitDelete = useCallback(async (id) => {
    const entry = pendingRef.current.get(id);
    if (!entry) return;
    pendingRef.current.delete(id);
    const [prefix, rawId] = String(id).split(/-(.+)/);
    const table = prefix === 'e' ? 'expenses' : prefix === 'i' ? 'incomes' : null;
    if (!table || !rawId) return;
    try {
      await mustSucceed(supabase.from(table).delete().eq('id', rawId));
      bumpRefresh(); // the row was only hidden here until now
    } catch (e) {
      setHiddenIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
      Alert.alert('Not deleted', failureText(e));
    }
  }, []);

  // Leaving the screen, or the app, flushes pending deletes so "deleted" is
  // never silently undone.
  useEffect(() => {
    const flush = () => {
      for (const [id, entry] of [...pendingRef.current]) {
        clearTimeout(entry.timer);
        commitDelete(id);
      }
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'background') flush(); });
    return () => { sub.remove(); flush(); };
  }, [commitDelete]);

  const folded = (id) => {
    setHiddenIds((prev) => new Set(prev).add(id));
    setFoldingIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
  };

  const softDelete = (t) => {
    rowRefs.current.get(t.id)?.close();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFoldingIds((prev) => new Set(prev).add(t.id));
    const timer = setTimeout(() => commitDelete(t.id), UNDO_MS + 400);
    pendingRef.current.set(t.id, { timer, txn: t });
    show(`${t.label} deleted`, {
      icon: 'trash',
      action: 'Undo',
      onAction: () => {
        const entry = pendingRef.current.get(t.id);
        if (entry) { clearTimeout(entry.timer); pendingRef.current.delete(t.id); }
        [setHiddenIds, setFoldingIds].forEach((set) => set((prev) => { const n = new Set(prev); n.delete(t.id); return n; }));
      },
    });
  };

  const openEdit = (t) => {
    rowRefs.current.get(t.id)?.close();
    requireWrite('edit_txn', () => setEditTxn(t));
  };

  // Flatten day groups into one list with sticky header rows; drop soft-deleted
  // rows and recompute day totals so headers stay truthful mid-undo.
  const { items, stickyIndices } = useMemo(() => {
    const out = [];
    const sticky = [];
    const list = `${filter}|${periodLabel}`;
    const before = loaded && seen.current.list === list ? seen.current.ids : null;
    const ids = new Set();
    days.forEach((day) => {
      const visible = day.items.filter((t) => !hiddenIds.has(t.id));
      if (!visible.length) return;
      // `shown` is already in the display currency.
      const total = visible.reduce(
        (acc, t) => {
          if (t.type === 'income') acc.in += t.shown; else acc.out += t.shown;
          return acc;
        },
        { in: 0, out: 0 }
      );
      sticky.push(out.length);
      out.push({ kind: 'header', key: `h-${day.date}`, label: day.label, total, leaving: visible.every((t) => foldingIds.has(t.id)) });
      visible.forEach((t, i) => {
        ids.add(t.id);
        out.push({ kind: 'txn', key: t.id, txn: t, first: i === 0, last: i === visible.length - 1, leaving: foldingIds.has(t.id), fresh: !!before && !before.has(t.id) });
      });
    });
    if (loaded) seen.current = { list, ids };
    return { items: out, stickyIndices: sticky };
  }, [days, hiddenIds, foldingIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderItem = ({ item }) => {
    if (item.kind === 'header') {
      return (
        <FlowItem id={item.key} leaving={item.leaving}>
          <View style={{ backgroundColor: c('bg'), paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text accessibilityRole="header" style={{ flexShrink: 1, fontSize: 13, fontFamily: ff.semi, color: c('fgMuted') }}>{item.label}</Text>
            <Text style={[num(500), { fontSize: 13, color: c('fgMuted') }]}>
              {item.total.in > 0 ? <Text style={{ color: c('income') }}>{`${m(item.total.in, true)}${item.total.out > 0 ? '  ' : ''}`}</Text> : null}
              {item.total.out > 0 ? `-${m(item.total.out)}` : null}
            </Text>
          </View>
        </FlowItem>
      );
    }
    const t = item.txn;
    const income = t.type === 'income';
    const iconColor = t.color ? hsl(t.color) : income ? c('income') : c('fgMuted');
    const subtitle = t.cat !== t.label ? t.cat : t.time;
    const amount = <Text style={[num(600), bigText && { marginTop: 4 }, { fontSize: 15, color: income ? c('income') : c('fg') }]}>{`${income ? '+' : '-'}${mt(t)}`}</Text>;
    return (
      <View style={{ marginHorizontal: 14 }}>
        <FlowItem id={t.id} fresh={item.fresh} leaving={item.leaving} onGone={() => folded(t.id)}>
          <Swipeable
            ref={(ref) => { if (ref) rowRefs.current.set(t.id, ref); else rowRefs.current.delete(t.id); }}
            overshootRight={false}
            friction={2}
            rightThreshold={36}
            onSwipeableOpenStartDrag={() => actionRefs.current.get(t.id)?.prepare()}
            onSwipeableWillOpen={() => actionRefs.current.get(t.id)?.prepare()}
            renderRightActions={() => (
              <SwipeActions
                ref={(ref) => { if (ref) actionRefs.current.set(t.id, ref); else actionRefs.current.delete(t.id); }}
                id={t.id} first={item.first} last={item.last} onEdit={() => openEdit(t)} onDelete={() => softDelete(t)}
              />
            )}
          >
            <Pressable
              onPress={() => onOpenTxn && onOpenTxn(t)}
              accessible={false}
              style={({ pressed }) => [
                {
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 56,
                  backgroundColor: pressed ? c('surfaceHover') : c('surface'),
                  borderColor: c('border'), borderLeftWidth: 1, borderRightWidth: 1,
                  borderTopWidth: item.first ? 1 : 0, borderBottomWidth: item.last ? 1 : 1,
                  borderBottomColor: item.last ? c('border') : c('border', 0.4),
                  borderTopLeftRadius: item.first ? R.card : 0, borderTopRightRadius: item.first ? R.card : 0,
                  borderBottomLeftRadius: item.last ? R.card : 0, borderBottomRightRadius: item.last ? R.card : 0,
                },
              ]}
            >
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: alpha(iconColor, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={t.icon} size={17} color={iconColor} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }} numberOfLines={2}>{t.label}</Text>
                {subtitle ? <Text numberOfLines={1} style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{subtitle}</Text> : null}
                {bigText ? amount : null}
              </View>
              {bigText ? null : amount}
              <MenuButton onPress={() => setMenuTxn(t)} label={`Options for ${t.label}`} />
            </Pressable>
          </Swipeable>
        </FlowItem>
      </View>
    );
  };

  // The day headings float only once the top of the list has scrolled away. The
  // list draws the first one over the tabs when rows change before any scroll.
  const topH = useRef(Infinity);
  const [past, setPast] = useState(false);
  const listed = loaded && items.length > 0;
  useEffect(() => { if (!listed) setPast(false); }, [listed]);
  const onScroll = (e) => {
    onFabScroll(e);
    setPast(e.nativeEvent.contentOffset.y >= topH.current);
  };

  const ListHeader = (
    <View style={{ paddingTop: 14 }} onLayout={(e) => { topH.current = e.nativeEvent.layout.height; }}>
      <View style={{ paddingHorizontal: 14, marginBottom: mode === 'all' ? 12 : 4 }}><PeriodSelector /></View>
      {/* Search — visibly a button, opens the full search screen */}
      <View style={{ paddingHorizontal: 14 }}>
        <Pressable
          onPress={onSearch}
          accessibilityRole="button"
          accessibilityLabel="Search all activity"
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, backgroundColor: pressed ? c('surfaceHover') : c('input'), borderWidth: 1, borderColor: c('border'), borderRadius: R.input }]}
        >
          <Icon name="search" size={16} color={c('fgMuted')} />
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted') }}>Search all activity</Text>
        </Pressable>
      </View>
      {/* Filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 12, gap: 6 }}>
        {CHIPS.map(([id, tLabel]) => {
          const active = filter === id;
          return (
            <Pressable
              key={id}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); setFilter(id); }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              hitSlop={6}
              style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 9999, backgroundColor: active ? c('primary') : c('surfaceSecondary'), borderWidth: 1, borderColor: active ? 'transparent' : c('border') }}
            >
              <Text style={{ fontSize: 13, fontFamily: ff.med, color: active ? c('onPrimary') : c('fg') }}>{tLabel}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  let body;
  if (!loaded) {
    body = <View>{ListHeader}{error ? <ErrorState onRetry={reload} /> : <View style={{ paddingHorizontal: 14 }}><ScreenSkeleton rows={5} hero={false} /></View>}</View>;
  } else if (!items.length) {
    const what = filter === 'Income' ? 'money in' : filter === 'Expenses' ? 'money out' : 'activity';
    const where = mode === 'all' ? '' : isCurrent ? ' this month' : ` in ${periodLabel}`;
    body = (
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c('primary')} colors={[c('primary')]} />}>
        {ListHeader}
        <EmptyState
          mascot={filter === 'All' ? 'receipt' : undefined} icon="filter" compact={filter !== 'All'}
          title={`No ${what}${where}`}
          message={empty && (isCurrent || mode === 'all') ? 'Tap + when you spend or get paid. It takes a few seconds.' : filter !== 'All' && !empty ? 'Choose Everything to see the rest.' : 'Use the arrows above to look at another period.'}
        />
      </ScrollView>
    );
  } else {
    body = (
      <FlashList
        ref={list}
        data={items}
        drawDistance={600} // a hard flick outruns the default and shows bare background
        renderItem={renderItem}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        estimatedItemSize={60}
        stickyHeaderIndices={past ? stickyIndices : undefined}
        ListHeaderComponent={ListHeader}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c('primary')} colors={[c('primary')]} />}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {body}
      <TransactionEditSheet
        open={!!editTxn}
        txn={editTxn}
        onClose={() => setEditTxn(null)}
      />
      <ActionSheet
        open={!!menuTxn} title={menuTxn?.label} subtitle={menuTxn ? mt(menuTxn) : undefined} onClose={() => setMenuTxn(null)}
        options={menuTxn ? [
          { label: 'Edit', icon: 'pencil', onPress: () => openEdit(menuTxn) },
          { label: 'Delete', icon: 'trash', destructive: true, onPress: () => softDelete(menuTxn) },
        ] : []}
      />
    </View>
  );
}
