import React from 'react';
import { View } from 'react-native';
import { c } from '../theme/tokens';
import { Card, ListRow } from '../components';
import { EmptyState } from '../components/EmptyState';
import { useAttention } from '../contexts/AttentionContext';

/** What the bell counts: late bills, passed limits, goal dates, unconfirmed email. */
export default function AttentionScreen({ onNavigate }) {
  const { items } = useAttention();
  if (!items.length) {
    return <EmptyState mascot="safe" title="Nothing needs you" message="No late bills, no budget passed, no goal date close." />;
  }
  return (
    <View style={{ padding: 14, paddingBottom: 28 }}>
      <Card padded={false}>
        {items.map((it, i) => (
          <ListRow key={it.id} icon={it.icon} iconColor={c(it.tone)} title={it.title} subtitle={it.subtitle} last={i === items.length - 1} onPress={it.nav ? () => onNavigate && onNavigate(it.nav) : undefined} />
        ))}
      </Card>
    </View>
  );
}
