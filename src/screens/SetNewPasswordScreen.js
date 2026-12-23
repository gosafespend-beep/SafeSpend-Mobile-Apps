import React, { useState } from 'react';
import { View, Text, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Input, Button, LinkButton } from '../components';
import { MIN_PASSWORD, authErrorText, passwordStrength } from '../lib/authText';
import { useAuth } from '../contexts/AuthContext';

/** Shown after a password-reset deep link opens the app (recovery session). */
export default function SetNewPasswordScreen({ topInset = 0 }) {
  const { updatePasswordFromReset, clearRecovery, signOut } = useAuth();
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (next.length < MIN_PASSWORD) { setError(`Use at least ${MIN_PASSWORD} characters.`); return; }
    setBusy(true);
    const { error: e } = await updatePasswordFromReset(next);
    setBusy(false);
    if (e) { setError(authErrorText(e)); return; }
    clearRecovery();
    Alert.alert('Password changed', 'Use the new one from now on.');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c('bg') }}>
      <View style={{ flex: 1, paddingTop: topInset + 60, paddingHorizontal: 24 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), letterSpacing: -0.3, marginBottom: 20 }}>Choose a new password</Text>

        <View style={{ gap: 14 }}>
          <Input label="New password" placeholder={`At least ${MIN_PASSWORD} characters`} value={next} onChange={setNext} secure autoComplete="new-password" textContentType="newPassword" hint={passwordStrength(next)?.label} />
          {error ? <Text style={{ color: c('expense'), fontSize: 15, lineHeight: 21, fontFamily: ff.med }} accessibilityLiveRegion="polite">{error}</Text> : null}
          <Button block size="lg" onPress={submit} disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </View>

        <View style={{ alignItems: 'center', marginTop: 22 }}>
          <LinkButton onPress={signOut} tone={c('fgMuted')}>Cancel</LinkButton>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
