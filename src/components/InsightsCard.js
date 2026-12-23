import React from 'react';
import { View, Text } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Icon, Card } from './index';

const TONE = {
  warning: { color: 'warning', icon: 'alertTriangle' },
  success: { color: 'income', icon: 'check' },
  info: { color: 'fgMuted', icon: 'info' },
  tip: { color: 'primary', icon: 'lightbulb' },
};

/** Things worth knowing about this month, on Home. */
export function InsightsCard({ insights = [] }) {
  if (!insights.length) return null;
  return (
    <Card title="Worth knowing">
      <View style={{ gap: 14, paddingTop: 6 }}>
        {insights.map((it) => {
          const t = TONE[it.type] || TONE.info;
          return (
            <View key={it.title} accessible style={{ flexDirection: 'row', gap: 12 }}>
              <Icon name={t.icon} size={18} color={c(t.color)} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>{it.title}</Text>
                <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2, lineHeight: 19 }}>{it.message}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}
