import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { c, hsl, ff } from '../theme/tokens';
import { Card, Button, Icon, MenuButton } from '../components';
import { Hero, HeroAmount, Facts } from '../components/Hero';
import { TxnRow } from '../components/TxnRow';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { money } from '../lib/format';
import { formatDate } from '../lib/date';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useGone, without } from '../lib/gone';
import { deleteAccount } from './AccountsScreen';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useAccounts } from '../hooks/useAccounts';
import { useAccountActivity } from '../hooks/useDetails';
import { typeLabel } from '../lib/accountTypes';
import AccountTxnSheet from '../sheets/AccountTxnSheet';
import AccountSheet from '../sheets/AccountSheet';
import TransferSheet from '../sheets/TransferSheet';

export default function AccountDetailScreen({ account, onOpenTxn, onClose }) {
  const { data } = useAccounts();
  const { requireWrite } = useEntitlement();
  // The row that was tapped is only a starting point: after a payment or an
  // edit, the balance here has to follow.
  const accounts = data?.accounts || [];
  const a = accounts.find((x) => x.id === account?.id) || (data ? null : account);
  const { monthIn, monthOut, txns: listed, loaded, error, reload } = useAccountActivity(account?.id);
  const txns = without(listed, useGone());
  const [move, setMove] = useState(null); // the transfer whose menu is open
  const [sheet, setSheet] = useState(null); // 'deposit' | 'withdraw' | 'edit' | 'transfer' | 'menu'
  if (!a) return data ? <EmptyState icon="wallet" title="This account is gone" message="It was deleted, maybe on another device." /> : <ScreenSkeleton />;

  const m = (n) => money(n, { currency: a.currency });
  const open = (what) => requireWrite('account', () => setSheet(what));
  const canMove = accounts.length > 1;

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Hero tone={hsl(a.color)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: hsl(a.color, 0.2), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={a.icon} size={20} color={hsl(a.color)} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{a.name}</Text>
            <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{`${typeLabel(a.type)} · ${a.currency}`}</Text>
          </View>
          <MenuButton onPress={() => setSheet('menu')} label={`Options for ${a.name}`} />
        </View>
        <HeroAmount label={a.credit ? (a.balance < 0 ? 'Paid ahead' : 'You owe') : 'Balance'} value={a.credit ? Math.abs(a.balance) : a.balance} format={m} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          <Button size="sm" variant="secondary" icon="plus" onPress={() => open(a.credit && canMove ? 'transfer' : 'deposit')}>{a.credit ? 'Pay it off' : 'Money in'}</Button>
          <Button size="sm" variant="secondary" icon="receipt" onPress={() => open('withdraw')}>{a.credit ? 'New purchase' : 'Money out'}</Button>
          {canMove && !a.credit ? <Button size="sm" variant="secondary" icon="arrowUpDown" onPress={() => open('transfer')}>Transfer</Button> : null}
        </View>
      </Hero>

      <Card title="This month">
        <Facts items={[
          { label: a.credit ? 'Refunds' : 'In', value: m(monthIn), color: monthIn > 0 ? c('income') : undefined },
          { label: a.credit ? 'Bought' : 'Out', value: m(monthOut) },
        ]} />
      </Card>

      <Card title="Latest" padded={false}>
        {!loaded ? (error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton rows={3} hero={false} />) : !txns.length ? (
          <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), padding: 16, paddingTop: 6 }}>Nothing on this account yet.</Text>
        ) : txns.map((t, i) => (
          <TxnRow key={t.id} txn={t} currency={a.currency} showDate last={i === txns.length - 1} onPress={t.type === 'transfer' ? () => setMove(t) : onOpenTxn ? () => onOpenTxn(t) : undefined} />
        ))}
      </Card>

      <AccountTxnSheet open={sheet === 'deposit' || sheet === 'withdraw'} mode={sheet === 'withdraw' ? 'withdraw' : 'deposit'} account={a} onClose={() => setSheet(null)} />
      <AccountSheet open={sheet === 'edit'} editing={a} onClose={() => setSheet(null)} />
      <TransferSheet open={sheet === 'transfer'} accounts={accounts} from={a.credit ? undefined : a.id} to={a.credit ? a.id : undefined} onClose={() => setSheet(null)} />
      <ActionSheet open={sheet === 'menu'} title={a.name} onClose={() => setSheet(null)} options={[
        { label: 'Edit', icon: 'pencil', onPress: () => open('edit') },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => deleteAccount(a, onClose) },
      ]} />
      <ActionSheet open={!!move} title={move?.label} subtitle={move ? `${m(move.amount)} · ${formatDate(move.date)}` : undefined} onClose={() => setMove(null)} options={move ? [
        { label: 'Delete this transfer', icon: 'trash', destructive: true, onPress: () => confirmDelete({
          id: move.id, title: `Delete the transfer of ${m(move.amount)} on ${formatDate(move.date)}?`, message: `${a.name} and the other account go back to what they were before it. This can’t be undone.`,
          run: () => mustSucceed(supabase.from('transfers').delete().eq('id', move.id.slice(2))),
        }) },
      ] : []} />
    </View>
  );
}
