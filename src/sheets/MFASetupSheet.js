import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Alert, ActivityIndicator } from 'react-native';
import { FormSheet } from '../components/FormSheet';
import Mascot from '../components/Mascot';
import { failureText } from '../lib/confirm';
import { useToast } from '../contexts/ToastContext';
import { c, ff, num } from '../theme/tokens';
import { useAuth } from '../contexts/AuthContext';

/** Turn two-step sign-in (TOTP) on or off. */
export default function MFASetupSheet({ open, onClose, onChanged, bottomInset = 0 }) {
  const { getMFAFactors, enrollMFA, challengeMFA, verifyMFA, unenrollMFA } = useAuth();
  const { show } = useToast();
  const [factor, setFactor] = useState(null); // existing verified factor
  const [enroll, setEnroll] = useState(null); // { factorId, secret }
  const [challengeId, setChallengeId] = useState(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    (async () => {
      setLoading(true); setErr(''); setCode(''); setEnroll(null); setFactor(null);
      const { data } = await getMFAFactors();
      const verified = data?.totp?.find((f) => f.status === 'verified');
      if (!active) return;
      if (verified) { setFactor(verified); setLoading(false); return; }
      const { data: en, error } = await enrollMFA();
      if (!active) return;
      if (error || !en) { setErr('We couldn’t start this. Close it and try again.'); setLoading(false); return; }
      setEnroll({ factorId: en.id, secret: en.totp?.secret });
      const { data: ch } = await challengeMFA(en.id);
      if (active && ch) setChallengeId(ch.id);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const verify = async () => {
    if (code.length < 6 || !enroll || !challengeId) return;
    setBusy(true); setErr('');
    const { error } = await verifyMFA(enroll.factorId, challengeId, code);
    setBusy(false);
    if (error) { setErr('That code is not right. Codes change every 30 seconds, so use the newest one.'); setCode(''); return; }
    if (onChanged) onChanged();
    onClose();
    show('Two-step sign-in is on');
  };

  const remove = () =>
    Alert.alert('Turn off two-step sign-in?', 'Your password alone will be enough to get in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn off', style: 'destructive', onPress: async () => {
        const { error } = await unenrollMFA(factor.id);
        if (error) Alert.alert('Still on', failureText(error));
        else { if (onChanged) onChanged(); onClose(); }
      } },
    ]);

  const text = { fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fg') };
  const ready = !loading && (factor || enroll);
  return (
    <FormSheet free open={open} onClose={onClose} title="Two-step sign-in" onSave={!ready ? undefined : factor ? remove : verify} saving={busy} saveLabel={factor ? 'Turn it off' : 'Turn it on'} saveVariant={factor ? 'destructive' : 'primary'} error={err} bottomInset={bottomInset}>
      {loading ? <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={c('primary')} /></View> : factor ? (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
          <Mascot name="proud" height={110} />
          <Text style={[text, { textAlign: 'center' }]}>It’s on. You enter a code from your authenticator app each time you sign in.</Text>
        </View>
      ) : enroll ? (
        <>
          <Text style={text}>1. In an authenticator app, such as Google Authenticator, add an account with this key. Press and hold to copy it.</Text>
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: c('surfaceSecondary') }}>
            <Text selectable style={[num(600), { fontSize: 15, lineHeight: 22, letterSpacing: 1.5, color: c('fg'), textAlign: 'center' }]}>{enroll.secret}</Text>
          </View>
          <Text style={text}>2. Enter the 6 digits it shows.</Text>
          <TextInput value={code} onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))} accessibilityLabel="6-digit code" placeholder="000000" placeholderTextColor={c('fgMuted')} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} maxFontSizeMultiplier={1.3}
            style={[num(700), { height: 60, textAlign: 'center', fontSize: 28, letterSpacing: 8, color: c('fg'), backgroundColor: c('input'), borderWidth: 1, borderColor: err ? c('expense') : c('border'), borderRadius: 12 }]} />
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted') }}>Keep the key somewhere safe. You need it if you lose this phone.</Text>
        </>
      ) : null}
    </FormSheet>
  );
}
