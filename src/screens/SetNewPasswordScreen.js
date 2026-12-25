import React, { useState } from 'react';
import { View, Text, Alert } from 'react-native';
import { KeyboardRoom } from '../components/KeyboardRoom';
import { c, ff } from '../theme/tokens';
import { Input, Button, LinkButton } from '../components';
import { PASSWORD_RULE, authErrorText, passwordNeeds, passwordStrength } from '../lib/authText';
import { useAuth } from '../contexts/AuthContext';

/** Shown after a password-reset deep link opens the app (recovery session). */
export default function SetNewPasswordScreen({ topInset = 0 }) {
  const { updatePasswordFromReset, clearRecovery, signOut } = useAuth();
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (passwordNeeds(next)) { setError(`${passwordNeeds(next)}.`); return; }
    setBusy(true);
    const { error: e } = await updatePasswordFromReset(next);
    setBusy(false);
    if (e) { setError(authErrorText(e)); return; }
    clearRecovery();
    Alert.alert('Password changed', 'Use the new one from now on.');
  };

  return (
    <KeyboardRoom style={{ backgroundColor: c('bg') }}>
      <View style={{ flex: 1, paddingTop: topInset + 60, paddingHorizontal: 24 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), letterSpacing: -0.3, marginBottom: 20 }}>Choose a new password</Text>

        <View style={{ gap: 14 }}>
          <Input label="New password" placeholder={PASSWORD_RULE} value={next} onChange={setNext} secure autoComplete="new-password" textContentType="newPassword" hint={passwordStrength(next)?.label} />
          {error ? <Text style={{ color: c('expense'), fontSize: 15, lineHeight: 21, fontFamily: ff.med }} accessibilityLiveRegion="polite">{error}</Text> : null}
          <Button block size="lg" onPress={submit} disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </View>

        <View style={{ alignItems: 'center', marginTop: 22 }}>
          <LinkButton onPress={signOut} tone={c('fgMuted')}>Cancel</LinkButton>
        </View>
      </View>
    </KeyboardRoom>
  );
}
