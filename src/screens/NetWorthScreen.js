import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { FlowList } from '../components/motion';
import { c, ff } from '../theme/tokens';
import { Card, Sparkline, SectionHeader, LinkButton, ListRow } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useGone, without } from '../lib/gone';
import { useNetWorth, ASSET_CATEGORIES, LIABILITY_CATEGORIES } from '../hooks/useNetWorth';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import NetWorthSheet from '../sheets/NetWorthSheets';

const catLabel = (list, v) => list.find((x) => x.value === v)?.label || v;

/** Rows in a card, or a sentence when there are none. */
function Rows({ rows, empty }) {
  return (
    <Card padded={false}>
      {rows.length ? <FlowList>{rows.map((r, i) => <ListRow {...r} key={r.id} last={i === rows.length - 1} />)}</FlowList>
        : <Text style={{ fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fgMuted'), padding: 16 }}>{empty}</Text>}
    </Card>
  );
}

export default function NetWorthScreen({ onNavigate }) {
  const { data, error, reload } = useNetWorth();
  const { settings } = useSettings();
  const { requireWrite } = useEntitlement();
  const [sheet, setSheet] = useState(null); // { kind, editing }
  const [menu, setMenu] = useState(null); // { kind, item }
  const gone = useGone();
  const m = (n) => money(n, { currency: settings.currency });

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const { netWorth, totalAssets, totalLiabilities, accountAssets, accountLiabs, assets, liabilities, trackedDebts, trend, multiCurrency } = data;
  const approx = multiCurrency ? '≈ ' : '';
  const open = (kind, editing = null) => requireWrite('networth', () => setSheet({ kind, editing }));
  const go = (route) => (onNavigate ? () => onNavigate(route) : undefined);
  const own = (kind, list) => (x) => ({
    id: x.id, title: x.name, subtitle: catLabel(list, x.category), right: money(x.nativeValue, { currency: x.currency || settings.currency }),
    onPress: () => open(kind, x), menu: () => setMenu({ kind, item: x }),
  });

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      <Hero>
        <HeroAmount label="What you own minus what you owe" value={netWorth} format={(n) => `${approx}${m(n)}`} note={multiCurrency ? `Converted to ${settings.currency} at today’s rate.` : null} />
        {trend ? <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ marginTop: 12 }}><Sparkline color={c('primary')} data={trend} height={56} /></View> : null}
        <Facts style={{ marginTop: 8 }} items={[{ label: 'You own', value: `${approx}${m(totalAssets)}` }, { label: 'You owe', value: `${approx}${m(totalLiabilities)}` }]} />
      </Hero>

      <SectionHeader title="What you own" action={<LinkButton icon="plus" onPress={() => open('asset')} label="Add something you own">Add</LinkButton>} />
      <Rows empty="Nothing here yet. Add savings elsewhere, property, a car or investments." rows={[
        accountAssets > 0 && { id: 'accounts', title: 'Accounts', subtitle: 'From your accounts here', right: m(accountAssets), onPress: go('accounts') },
        ...without(assets, gone).map(own('asset', ASSET_CATEGORIES)),
      ].filter(Boolean)} />

      <SectionHeader title="What you owe" action={<LinkButton icon="plus" onPress={() => open('liability')} label="Add something you owe">Add</LinkButton>} />
      <Rows empty="Nothing added. A loan you are paying down belongs in Debts, where you can follow it." rows={[
        accountLiabs > 0 && { id: 'cards', title: 'Credit cards', subtitle: 'From your accounts here', right: m(accountLiabs), onPress: go('accounts') },
        ...(trackedDebts || []).map((d) => ({ id: `debt-${d.id}`, title: d.name, subtitle: 'From Debts', right: m(d.value), onPress: go('debts') })),
        ...without(liabilities, gone).map(own('liability', LIABILITY_CATEGORIES)),
      ].filter(Boolean)} />

      <NetWorthSheet open={!!sheet} kind={sheet?.kind} editing={sheet?.editing} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.item.name} onClose={() => setMenu(null)} options={menu ? [
        { label: 'Edit', icon: 'pencil', onPress: () => open(menu.kind, menu.item) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => confirmDelete({
          id: menu.item.id, title: `Delete ${menu.item.name}?`, message: 'It no longer counts toward your net worth. This can’t be undone.',
          run: () => mustSucceed(supabase.from(menu.kind === 'asset' ? 'assets' : 'liabilities').delete().eq('id', menu.item.id)),
        }) },
      ] : []} />
    </View>
  );
}
