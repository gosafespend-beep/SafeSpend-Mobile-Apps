import React, { useState } from 'react';
import { View, Text, Image, ScrollView, Linking, Platform } from 'react-native';
import { KeyboardRoom, useKeyboardHeight } from '../components/KeyboardRoom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import * as AppleAuthentication from 'expo-apple-authentication';
import { c, ff, currentThemeMode } from '../theme/tokens';
import { Input, Button, Icon, LinkButton } from '../components';
import { Segmented } from '../components/Segmented';
import { PASSWORD_RULE, passwordNeeds, passwordStrength, authErrorText } from '../lib/authText';
import { useAuth } from '../contexts/AuthContext';
import { track } from '../lib/analytics';
import { useBackButton } from '../hooks/useBackButton';

const logo = require('../../assets/gosafespend-icon-transparent.png');
const TERMS_URL = 'https://gosafespend.com/terms-of-service';
const PRIVACY_URL = 'https://gosafespend.com/privacy-policy';

// Official 4-colour Google mark — renders correctly on any background (light or dark).
function GoogleMark() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <Path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <Path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <Path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </Svg>
  );
}


export default function AuthScreen({ topInset = 0, initialMode = 'signin', onBackToWelcome }) {
  const insets = useSafeAreaInsets();
  const { signIn, signUp, resendConfirmation, signInWithGoogle, signInWithApple, resetPassword } = useAuth();
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [waiting, setWaiting] = useState(''); // the address a confirmation link went to

  const strength = passwordStrength(password);
  const signup = mode === 'signup';
  const switchMode = (next) => { setMode(next); setError(''); setNotice(''); setWaiting(''); };
  useBackButton(() => { if (!signup) return false; switchMode('signin'); return true; });

  const handleEmail = async () => {
    setError(''); setNotice('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    // Enforced on sign-up only — existing accounts may predate this minimum and
    // must still be able to sign in.
    if (mode === 'signup' && passwordNeeds(password)) {
      setError(`Your password isn’t ready yet. ${passwordNeeds(password)}.`);
      return;
    }
    setBusy(true);
    if (mode === 'signin') {
      const { error } = await signIn(email.trim(), password);
      if (error) {
        setError(authErrorText(error));
        if (/not confirmed/i.test(error.message || '')) setWaiting(email.trim());
      } else track('signin', { method: 'email' });
      // success: RootNavigator's session gate advances automatically.
    } else {
      // One name field is friendlier than two at the highest-drop-off moment; the
      // first token is the given name, the rest (if any) the family name.
      const parts = fullName.trim().split(/\s+/).filter(Boolean);
      const { error, signedIn } = await signUp(email.trim(), password, parts[0] || '', parts.slice(1).join(' '));
      if (error) setError(authErrorText(error));
      else {
        track('signup', { method: 'email' });
        // Inline, not an Alert: until the link is opened there is no session, so
        // the user stays on this screen and needs the message to persist.
        if (!signedIn) { setNotice(`We sent a link to ${email.trim()}. Open it on this phone to finish. If it isn’t there in a minute, look in spam.`); setWaiting(email.trim()); }
      }
    }
    setBusy(false);
  };

  const sendAgain = async () => {
    setError('');
    setBusy(true);
    const { error } = await resendConfirmation(waiting);
    setBusy(false);
    if (error) setError(authErrorText(error));
    else setNotice(`Sent again to ${waiting}. Use the newest link.`);
  };

  const handleGoogle = async () => {
    setError(''); setNotice('');
    setBusy(true);
    const { error } = await signInWithGoogle();
    if (error) setError(authErrorText(error));
    else track('signin', { method: 'google' });
    setBusy(false);
  };

  const handleApple = async () => {
    setError(''); setNotice('');
    setBusy(true);
    const { error } = await signInWithApple();
    if (error) setError(authErrorText(error));
    else track('signin', { method: 'apple' });
    setBusy(false);
  };

  const handleForgot = async () => {
    setError(''); setNotice('');
    if (!email.trim()) {
      setError('Enter your email first, then tap this again.');
      return;
    }
    const { error } = await resetPassword(email.trim());
    if (error) setError(authErrorText(error));
    else setNotice('If there is an account with this email, a link to set a new password is on its way.');
  };

  const typing = useKeyboardHeight() > 0;

  return (
    <KeyboardRoom style={{ backgroundColor: c('bg') }}>
    <ScrollView contentContainerStyle={{ paddingTop: topInset + 32, paddingHorizontal: 24, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', marginBottom: 24 }}>
        {/* Out of the way while typing, so the button below stays in reach. */}
        {typing ? null : <Image source={logo} accessibilityLabel="SafeSpend" style={{ width: 72, height: 72, marginBottom: 14 }} resizeMode="contain" />}
        <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, letterSpacing: -0.3, color: c('fg') }}>{signup ? 'Create your account' : 'Welcome back'}</Text>
      </View>

      <Segmented style={{ marginBottom: 18 }} options={[['signin', 'Sign in'], ['signup', 'Create account']]} value={mode} onChange={switchMode} />

      <View style={{ gap: 14 }}>
        {signup ? <Input label="First name (optional)" placeholder="What should we call you?" value={fullName} onChange={setFullName} autoComplete="name" textContentType="name" autoCapitalize="words" /> : null}
        <Input label="Email" placeholder="you@example.com" value={email} onChange={setEmail} keyboardType="email-address" autoComplete="email" textContentType="username" autoCapitalize="none" autoCorrect={false} />
        <Input label="Password" placeholder={signup ? PASSWORD_RULE : ''} value={password} onChange={setPassword} secure autoComplete={signup ? 'new-password' : 'current-password'} textContentType={signup ? 'newPassword' : 'password'} onSubmitEditing={handleEmail} />
        {signup && strength ? (
          <View style={{ marginTop: -6, gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[1, 2, 3, 4].map((i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 9999, backgroundColor: i <= strength.score ? c(strength.tone) : c('surfaceSecondary') }} />)}
            </View>
            <Text style={{ fontSize: 13, fontFamily: ff.med, color: c(strength.tone) }}>{strength.label}</Text>
          </View>
        ) : null}
        {!signup ? <View style={{ alignSelf: 'flex-end', marginTop: -6 }}><LinkButton onPress={handleForgot}>Forgot your password?</LinkButton></View> : null}
        {error ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10 }}>
            <Icon name="alertTriangle" size={18} color={c('expense')} />
            <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, fontFamily: ff.med, color: c('expense') }}>{error}</Text>
          </View>
        ) : null}
        {notice ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c('income', 0.4), backgroundColor: c('income', 0.08) }}>
            <Icon name="mail" size={18} color={c('income')} />
            <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, fontFamily: ff.reg, color: c('fg') }}>{notice}</Text>
          </View>
        ) : null}
        {waiting ? <View style={{ alignSelf: 'center' }}><LinkButton onPress={sendAgain} disabled={busy}>Send the link again</LinkButton></View> : null}
        <Button block size="lg" onPress={handleEmail} disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</Button>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 20 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c('border') }} />
        <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted') }}>or</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c('border') }} />
      </View>

      {/* Sign in with Apple — iOS only, required by App Store Guideline 4.8 since
          we offer Google. Uses Apple's official branded button. */}
      {Platform.OS === 'ios' ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={currentThemeMode() === 'light'
            ? AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={12}
          style={{ width: '100%', height: 52, marginBottom: 12 }}
          onPress={handleApple}
        />
      ) : null}

      <Button block size="lg" variant="outline" onPress={handleGoogle} disabled={busy}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <GoogleMark />
          <Text style={{ fontFamily: ff.med, fontSize: 15, color: c('fg') }}>Continue with Google</Text>
        </View>
      </Button>

      {signup ? (
        <Text style={{ fontSize: 13, lineHeight: 20, fontFamily: ff.reg, color: c('fgMuted'), textAlign: 'center', marginTop: 16 }}>
          By creating an account you agree to the <Text accessibilityRole="link" style={{ color: c('primary'), textDecorationLine: 'underline' }} onPress={() => Linking.openURL(TERMS_URL)}>terms of service</Text> and <Text accessibilityRole="link" style={{ color: c('primary'), textDecorationLine: 'underline' }} onPress={() => Linking.openURL(PRIVACY_URL)}>privacy policy</Text>.
        </Text>
      ) : null}

      {onBackToWelcome ? <View style={{ marginTop: 18, alignItems: 'center' }}><LinkButton onPress={onBackToWelcome} tone={c('fgMuted')}>Back to the start</LinkButton></View> : null}
    </ScrollView>
    </KeyboardRoom>
  );
}
