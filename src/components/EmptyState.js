import React from 'react';
import { View, Text } from 'react-native';
import { c, ff, alpha } from '../theme/tokens';
import { Button, Icon } from './index';
import Mascot from './Mascot';

/**
 * Consistent empty state: a picture, a title, one explanatory line and
 * (optionally) the next step. Pass `mascot` for a whole empty screen; `icon`
 * for a small gap inside a card.
 */
export function EmptyState({ icon = 'tag', mascot, tone, title, message, actionLabel, onAction, compact }) {
  const t = tone || c('primary');
  return (
    <View style={{ alignItems: 'center', paddingVertical: compact ? 20 : 32, paddingHorizontal: 24, gap: 10 }}>
      {mascot ? <Mascot name={mascot} height={compact ? 96 : 132} /> : (
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: alpha(t, 0.14), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={26} color={t} />
        </View>
      )}
      {title ? <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg'), textAlign: 'center' }}>{title}</Text> : null}
      {message ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', lineHeight: 21, maxWidth: 310 }}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: 6 }}>
          <Button icon="plus" onPress={onAction}>{actionLabel}</Button>
        </View>
      ) : null}
    </View>
  );
}
