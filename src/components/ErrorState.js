import React from 'react';
import { View, Text } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Button } from './index';
import Mascot from './Mascot';

/** Friendly load-failure state with a retry, used in place of an endless spinner. */
export function ErrorState({ onRetry, title = 'We couldn’t load this', message = 'Your data is safe. Check your connection, then try again.' }) {
  return (
    <View style={{ padding: 32, alignItems: 'center', gap: 10 }}>
      <Mascot name="steady" height={120} />
      <Text accessibilityRole="header" style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg'), textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', lineHeight: 21, maxWidth: 300 }}>{message}</Text>
      {onRetry ? <View style={{ marginTop: 6 }}><Button variant="outline" icon="refresh" onPress={onRetry}>Try again</Button></View> : null}
    </View>
  );
}
