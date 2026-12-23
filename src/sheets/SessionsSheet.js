import React from 'react';
import { View, Text, ActivityIndicator, Alert } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Icon, Badge, LinkButton } from '../components';
import { ErrorState } from '../components/ErrorState';
import { FormSheet } from '../components/FormSheet';
import { useSessions } from '../hooks/useSessions';

/** Where the account is signed in, with a way to end each one from here. */
export default function SessionsSheet({ open, onClose, bottomInset = 0 }) {
  const { sessions, loading, error, reload, revoke } = useSessions(open);

  const confirmRevoke = (s) =>
    Alert.alert('Sign out there?', s.device, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: async () => {
        const res = await revoke(s.id);
        if (!res.ok) Alert.alert('Still signed in there', 'That didn’t work. Please try again.');
      } },
    ]);

  return (
    <FormSheet free open={open} onClose={onClose} title="Where you’re signed in" bottomInset={bottomInset}>
      {loading ? <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={c('primary')} /></View>
        : error ? <ErrorState onRetry={reload} />
          : !sessions.length ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', padding: 20 }}>Only on this phone.</Text>
            : (
              <View>
                {sessions.map((s, i) => (
                  <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c('border') }}>
                    <Icon name="smartphone" size={20} color={c('fgMuted')} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }} numberOfLines={2}>{s.device}</Text>
                      {s.ip ? <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{s.ip}</Text> : null}
                    </View>
                    {s.is_current ? <Badge variant="income">This phone</Badge> : <LinkButton tone={c('expense')} label={`Sign out ${s.device}`} onPress={() => confirmRevoke(s)}>Sign out</LinkButton>}
                  </View>
                ))}
              </View>
            )}
    </FormSheet>
  );
}
