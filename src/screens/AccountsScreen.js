import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { FlowList } from '../components/motion';
import { c, hsl, ff } from '../theme/tokens';
import { SectionHeader, Button, Card, LinkButton, ListRow } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useGone, without } from '../lib/gone';
import { typeLabel } from '../lib/accountTypes';
import { useAccounts } from '../hooks/useAccounts';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useFx } from '../contexts/FxContext';
import AccountSheet from '../sheets/AccountSheet';
import TransferSheet from '../sheets/TransferSheet';

export const deleteAccount = (a, done) => confirmDelete({
  id: a.id, title: `Delete ${a.name}?`,
  message: 'Its balance and transfers are removed. Spending and income stay in Activity, without an account. This can’t be undone.',
  run: () => mustSucceed(supabase.rpc('delete_account_cascade', { p_account_id: a.id })),
  done,
});

export default function AccountsScreen({ onOpen }) {
  const { data, error, reload } = useAccounts();
  const { settings } = useSettings();
  const { hasRate } = useFx();
  const { requireWrite } = useEntitlement();
  const [sheet, setSheet] = useState(null); // { editing } | 'transfer'
  const [menu, setMenu] = useState(null);
  const gone = useGone();
  const m = (n) => money(n, { currency: settings.currency });

  if (!data) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton />;

  const accounts = without(data.accounts, gone);
  const { netAssets, netLiabs, netWorth, multiCurrency } = data;
  const approx = multiCurrency ? '≈ ' : '';
  // Millions of shillings beside a name leave the name no room. All rows change
  // together, so the amounts still line up.
  const stacked = accounts.some((a) => money(Math.abs(a.balance), { currency: a.currency }).length > 13);
  // Totals can only add these up one to one, so say so.
  const noRate = [...new Set(accounts.filter((a) => a.isActive && !hasRate(a.currency)).map((a) => a.currency))];
  const edit = (editing) => requireWrite('account', () => setSheet({ editing }));

  if (!accounts.length) {
    return (
      <>
        <EmptyState mascot="wallet" title="No accounts yet" message="Add the account or cash you spend from. Safe to Spend starts from its balance." actionLabel="Add an account" onAction={() => edit(null)} />
        <AccountSheet open={!!sheet} editing={null} onClose={() => setSheet(null)} />
      </>
    );
  }

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 12 }}>
      <Hero>
        <HeroAmount label={netLiabs > 0 ? 'In your accounts, after cards' : 'In your accounts'} value={netWorth} format={(n) => `${approx}${m(n)}`} note={multiCurrency ? `Converted to ${settings.currency} at today’s rate.` : null} />
        {netLiabs > 0 ? <Facts style={{ marginTop: 8 }} items={[{ label: 'You have', value: `${approx}${m(netAssets)}` }, { label: 'You owe on cards', value: `${approx}${m(netLiabs)}` }]} /> : null}
        {noRate.length ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('warning'), marginTop: 6 }}>{`We have no exchange rate for ${noRate.join(', ')}, so this total is not exact.`}</Text> : null}
      </Hero>

      <SectionHeader title="Accounts" action={<LinkButton icon="plus" onPress={() => edit(null)}>Add an account</LinkButton>} />
      <Card padded={false}>
        <FlowList>
          {accounts.map((a, i) => (
            <ListRow
              stacked={stacked}
              key={a.id} icon={a.icon} iconColor={hsl(a.color)} title={a.name}
              subtitle={[typeLabel(a.type), a.currency !== settings.currency ? a.currency : null].filter(Boolean).join(' · ')}
              right={money(a.credit ? Math.abs(a.balance) : a.balance, { currency: a.currency })}
              rightSub={a.credit ? (a.balance < 0 ? 'paid ahead' : 'owed') : undefined}
              accent={!a.credit && a.balance < 0 ? 'problem' : undefined}
              onPress={() => onOpen && onOpen(a)} menu={() => setMenu(a)} last={i === accounts.length - 1}
            />
          ))}
        </FlowList>
      </Card>

      {accounts.length > 1 ? <Button block variant="outline" icon="arrowUpDown" onPress={() => requireWrite('transfer', () => setSheet('transfer'))}>Move money between accounts</Button> : null}

      <AccountSheet open={!!sheet && sheet !== 'transfer'} editing={sheet?.editing || null} onClose={() => setSheet(null)} />
      <TransferSheet open={sheet === 'transfer'} accounts={accounts} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.name} onClose={() => setMenu(null)} options={menu ? [
        { label: 'Edit', icon: 'pencil', onPress: () => edit(menu) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => deleteAccount(menu) },
      ] : []} />
    </View>
  );
}
