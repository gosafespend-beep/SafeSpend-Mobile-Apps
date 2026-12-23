import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ActivityIndicator, Alert } from 'react-native';
import { FormSheet } from '../components/FormSheet';
import { Icon, LinkButton } from '../components';
import { authErrorText } from '../lib/authText';
import { c, ff } from '../theme/tokens';
import { useAuth } from '../contexts/AuthContext';

const PROVIDERS = [
  { id: 'google', label: 'Google', icon: 'userCircle' },
];

export default function SocialAccountsSheet({ open, onClose, bottomInset = 0 }) {
  const { getIdentities, linkGoogle, unlinkIdentity } = useAuth();
  const [identities, setIdentities] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await getIdentities();
    setIdentities(data || []);
  }, [getIdentities]);

  useEffect(() => { if (open) { setIdentities(null); load(); } }, [open, load]);

  const linkedFor = (prov) => identities?.find((i) => i.provider === prov);
  const hasEmail = !!linkedFor('email');
  const linkedCount = (identities || []).length;

  const onLink = async () => {
    setBusy(true);
    const { error } = await linkGoogle();
    setBusy(false);
    if (error) Alert.alert('Google not added', authErrorText(error));
    else load();
  };

  const onUnlink = (identity) => {
    if (linkedCount <= 1) {
      Alert.alert('This is your only way in', 'Add another way to sign in first.');
      return;
    }
    Alert.alert('Stop signing in with Google?', 'You can add it again later.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          setBusy(true);
          const { error } = await unlinkIdentity(identity);
          setBusy(false);
          if (error) Alert.alert('Google not removed', authErrorText(error));
          else load();
        },
      },
    ]);
  };

  const row = (key, icon, label, on, action) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
      <Icon name={icon} size={20} color={c('fgMuted')} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{label}</Text>
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 1 }}>{on ? 'You can sign in this way' : 'Not set up'}</Text>
      </View>
      {action}
    </View>
  );

  return (
    <FormSheet free open={open} onClose={onClose} title="Ways to sign in" bottomInset={bottomInset}>
      {identities == null ? <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={c('primary')} /></View> : (
        <View>
          {hasEmail ? row('email', 'mail', 'Email and password', true) : null}
          {linkedFor('apple') ? row('apple', 'userCircle', 'Apple', true) : null}
          {PROVIDERS.map((p) => {
            const linked = linkedFor(p.id);
            return row(p.id, p.icon, p.label, !!linked, linked
              ? <LinkButton tone={c('expense')} disabled={busy} label={`Remove ${p.label}`} onPress={() => onUnlink(linked)}>Remove</LinkButton>
              : <LinkButton disabled={busy} label={`Add ${p.label}`} onPress={onLink}>Add</LinkButton>);
          })}
        </View>
      )}
    </FormSheet>
  );
}
