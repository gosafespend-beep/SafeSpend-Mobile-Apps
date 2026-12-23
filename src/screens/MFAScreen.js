import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { KeyboardRoom, useAutoFocus } from '../components/KeyboardRoom';
import { c, ff, num } from '../theme/tokens';
import { Button, LinkButton } from '../components';
import { isNetworkError } from '../lib/query';
import { useAuth } from '../contexts/AuthContext';

/**
 * Shown after password sign-in when the account has MFA enrolled (aal1 → aal2).
 * Without this, a user who enabled 2FA on the web could sign in on mobile with
 * just a password. RootNavigator renders this before the app when mfaRequired.
 */
export default function MFAScreen({ topInset = 0 }) {
  const { getMFAFactors, challengeMFA, verifyMFA, setMfaVerified, signOut } = useAuth();
  const [factorId, setFactorId] = useState(null);
  const [challengeId, setChallengeId] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const focus = useAutoFocus(!!challengeId && !loading);

  const startChallenge = async () => {
    setLoading(true);
    const { data, error: fErr } = await getMFAFactors();
    const factor = data?.totp?.find((f) => f.status === 'verified') || data?.totp?.[0];
    if (fErr || !factor) { setError('We couldn’t check your account. Check your connection and try again.'); setLoading(false); return; }
    setFactorId(factor.id);
    const { data: ch, error: cErr } = await challengeMFA(factor.id);
    if (cErr || !ch) { setError('We couldn’t check your account. Check your connection and try again.'); setLoading(false); return; }
    setChallengeId(ch.id);
    setLoading(false);
  };

  useEffect(() => { startChallenge(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (typed = code) => {
    if (typed.length < 6 || !factorId || !challengeId || verifying) return;
    setVerifying(true);
    setError('');
    const { error: vErr } = await verifyMFA(factorId, challengeId, typed);
    setVerifying(false);
    if (vErr && isNetworkError(vErr)) { setError('No connection. Check it and try again.'); return; }
    if (vErr) {
      setError('That code is not right. Codes change every 30 seconds, so use the newest one.');
      setCode('');
      startChallenge();
      return;
    }
    setMfaVerified();
  };

  return (
    <KeyboardRoom style={{ backgroundColor: c('bg') }}>
      <ScrollView contentContainerStyle={{ paddingTop: topInset + 48, paddingHorizontal: 24, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), letterSpacing: -0.3 }}>Enter your code</Text>
        <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 8, marginBottom: 22, lineHeight: 22 }}>Open your authenticator app and enter the 6 digits it shows for SafeSpend.</Text>
        {loading ? <ActivityIndicator color={c('primary')} /> : (
          <View style={{ gap: 14 }}>
            {challengeId ? <TextInput value={code} onChangeText={(t) => { const d = t.replace(/[^0-9]/g, '').slice(0, 6); setCode(d); if (d.length === 6 && code.length < 6) submit(d); }} accessibilityLabel="6-digit code" placeholder="000000" placeholderTextColor={c('fgMuted')} keyboardType="number-pad" autoComplete={Platform.OS === 'ios' ? 'one-time-code' : 'off'} textContentType="oneTimeCode" {...focus} maxLength={6} maxFontSizeMultiplier={1.3}
              style={[num(700), { height: 64, textAlign: 'center', fontSize: 28, letterSpacing: 10, color: c('fg'), backgroundColor: c('input'), borderWidth: 1, borderColor: error ? c('expense') : c('border'), borderRadius: 14 }]} /> : null}
            {error ? <Text accessibilityLiveRegion="polite" style={{ color: c('expense'), fontSize: 15, lineHeight: 21, fontFamily: ff.med }}>{error}</Text> : null}
            {challengeId ? <Button block size="lg" onPress={() => submit()} disabled={verifying || code.length < 6}>{verifying ? 'Checking…' : 'Continue'}</Button>
              : <Button block size="lg" onPress={() => { setError(''); startChallenge(); }}>Try again</Button>}
          </View>
        )}
        <View style={{ marginTop: 24, alignItems: 'center' }}><LinkButton onPress={signOut} tone={c('fgMuted')}>Use another account</LinkButton></View>
      </ScrollView>
    </KeyboardRoom>
  );
}
