import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { FlowList } from '../components/motion';
import { c, hsl, ff } from '../theme/tokens';
import { Card, Button, ListRow } from '../components';
import { Segmented } from '../components/Segmented';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { ScreenSkeleton } from '../components/Skeleton';
import ActionSheet from '../components/ActionSheet';
import { supabase } from '../lib/supabase';
import { mustSucceed } from '../lib/query';
import { confirmDelete } from '../lib/confirm';
import { useGone, without } from '../lib/gone';
import { useCategories } from '../hooks/useCategories';
import { useEntitlement } from '../contexts/EntitlementContext';
import CategorySheet from '../sheets/CategorySheet';

const usedText = (n) => (n ? `Used ${n === 1 ? 'once' : `${n} times`} this month` : 'Not used this month');

export default function CategoriesScreen() {
  const [tab, setTab] = useState('expense');
  const [sheet, setSheet] = useState(null); // { editing }
  const [menu, setMenu] = useState(null);
  const { data, loading, error, reload } = useCategories();
  const { requireWrite } = useEntitlement();
  const cats = without(data[tab], useGone());
  const table = tab === 'income' ? 'income_categories' : 'categories';
  const open = (editing = null) => requireWrite('category', () => setSheet({ editing }));

  if (!data.expense.length && !data.income.length) {
    if (error) return <ErrorState onRetry={reload} />;
    if (loading) return <ScreenSkeleton rows={5} hero={false} />;
  }

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 14 }}>
      <Segmented options={[['expense', 'Spending'], ['income', 'Income']]} value={tab} onChange={setTab} />
      {!cats.length ? (
        <EmptyState mascot="categories" title={tab === 'income' ? 'No income sources yet' : 'No categories yet'}
          message={tab === 'income' ? 'Add where your money comes from, like salary or freelance work.' : 'Add the things you spend on, like food or transport.'}
          actionLabel={tab === 'income' ? 'Add a source' : 'Add a category'} onAction={() => open()} />
      ) : (
        <>
          <Card padded={false}>
            <FlowList resetKey={tab}>
              {cats.map((k, i) => (
                <ListRow key={k.id} icon={k.icon} iconColor={hsl(k.color)} title={k.name}
                  subtitle={tab === 'expense' ? `${k.isNeed ? 'Need' : 'Want'} · ${usedText(k.count)}` : usedText(k.count)}
                  onPress={() => open(k)} menu={() => setMenu(k)} last={i === cats.length - 1} />
              ))}
            </FlowList>
          </Card>
          <Button block variant="outline" icon="plus" onPress={() => open()}>{tab === 'income' ? 'Add a source' : 'Add a category'}</Button>
          {tab === 'expense' ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center' }}>Needs and wants are compared in Reports.</Text> : null}
        </>
      )}

      <CategorySheet open={!!sheet} editing={sheet?.editing || null} kind={tab} onClose={() => setSheet(null)} />
      <ActionSheet open={!!menu} title={menu?.name} onClose={() => setMenu(null)} options={menu ? [
        { label: 'Edit', icon: 'pencil', onPress: () => open(menu) },
        { label: 'Delete', icon: 'trash', destructive: true, onPress: () => confirmDelete({
          id: menu.id, title: `Delete ${menu.name}?`,
          message: tab === 'expense' ? 'Past entries keep the name. Its budget is removed.' : 'Past entries keep the name.',
          run: () => mustSucceed(supabase.from(table).delete().eq('id', menu.id)),
        }) },
      ] : []} />
    </View>
  );
}
