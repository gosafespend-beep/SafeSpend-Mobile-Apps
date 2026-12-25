import React, { useState } from 'react';
import { View, Text, Pressable, Linking, Alert, ActivityIndicator, Share } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { c, ff, alpha } from '../theme/tokens';
import { Card, SectionHeader, Toggle, Icon } from '../components';
import Avatar from '../components/Avatar';
import { useProfileInfo } from '../hooks/useProfileInfo';
import { useAppLock, BIOMETRIC_LABEL } from '../contexts/AppLockContext';
import { useSettings } from '../contexts/SettingsContext';
import { ChangePasswordSheet, EditNameSheet } from '../sheets/ProfileSheets';
import CurrencySheet from '../sheets/CurrencySheet';
import CountrySheet from '../sheets/CountrySheet';
import { useRegion } from '../contexts/RegionContext';
import { countryLabel } from '../lib/countries';
import SessionsSheet from '../sheets/SessionsSheet';
import MFASetupSheet from '../sheets/MFASetupSheet';
import ImportWizard from '../sheets/ImportWizard';
import { useCategories } from '../hooks/useCategories';
import { formatDate, todayISO } from '../lib/date';
import { failureText, tryWrite } from '../lib/confirm';
import { plainError } from '../lib/query';
import { useToast } from '../contexts/ToastContext';
import SocialAccountsSheet from '../sheets/SocialAccountsSheet';
import ImportSheet from '../sheets/ImportSheet';
import ActionSheet from '../components/ActionSheet';
import { useAuth } from '../contexts/AuthContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useRefresh } from '../contexts/RefreshContext';
import { exportJSON, exportTransactionsCSV, deleteAllData, uploadAvatar } from '../lib/dataManagement';

const PRIVACY_URL = 'https://gosafespend.com/privacy-policy';
const TERMS_URL = 'https://gosafespend.com/terms-of-service';
const SUPPORT_EMAIL = 'support@gosafespend.com';

function SettingRow({ label, value, last, danger, arrow, hint, icon, iconColor, onPress }) {
  const tint = danger ? c('expense') : (iconColor || c('primary'));
  const inner = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16, minHeight: 52, borderBottomWidth: last ? 0 : 1, borderBottomColor: c('border', 0.4) }}>
      {icon ? (
        <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: alpha(tint, 0.14), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={16} color={tint} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: danger ? c('expense') : c('fg') }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{hint}</Text> : null}
      </View>
      {value ? <Text style={{ fontSize: 15, fontFamily: ff.reg, color: c('fgMuted'), flexShrink: 1, maxWidth: '45%' }} numberOfLines={1}>{value}</Text> : null}
      {arrow ? <Icon name="chevronRight" size={16} color={c('fgMuted')} /> : null}
    </View>
  );
  if (!onPress) return inner;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[label, value, hint].filter(Boolean).join(', ')} style={({ pressed }) => pressed && { backgroundColor: c('surfaceHover') }}>{inner}</Pressable>;
}

/** Inline toggle row with a leading icon — matches SettingRow's look. */
function ToggleRow({ label, hint, icon, iconColor, on, onPress, last }) {
  const tint = iconColor || c('primary');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16, minHeight: 52, borderBottomWidth: last ? 0 : 1, borderBottomColor: c('border', 0.4) }}>
      <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: alpha(tint, 0.14), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={16} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{hint}</Text> : null}
      </View>
      <Toggle on={on} label={label} onPress={onPress} />
    </View>
  );
}

const PROVIDER_LABEL = { email: 'Email', google: 'Google', apple: 'Apple' };
/** Every way in, not only the one the account began with. */
const waysIn = (user, first) => [...new Set(user?.app_metadata?.providers?.length ? user.app_metadata.providers : [first])].map((p) => PROVIDER_LABEL[p] || p).join(', ');

export default function ProfileScreen({ onReplayTour, onOpenSub }) {
  const { name, realName, email, initials, avatarUrl, plan, reload } = useProfileInfo();
  const { enabled: lockEnabled, supported: lockSupported, setEnabled: setLockEnabled } = useAppLock();
  const { settings, updateSetting, setShowCents, setStartOfWeek, setHideBalances } = useSettings();
  const { user, provider, isEmailVerified, resendVerification, deleteAccount } = useAuth();
  const { presentPaywall, requireWrite, isPremium } = useEntitlement();
  const { country, setCountry } = useRegion();
  const [countryOpen, setCountryOpen] = useState(false);
  const { bump } = useRefresh();
  const [busy, setBusy] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [mfaOpen, setMfaOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const { data: catData } = useCategories();
  const { show } = useToast();
  const [socialOpen, setSocialOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Read the real native versionName (correct in production; `Constants.expoConfig`
  // embeds a stale snapshot in release builds — it was showing an old version).
  const version = Application.nativeApplicationVersion || Constants.expoConfig?.version || '2.0.1';

  const runExport = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(user.id, settings.currency); } catch (e) { Alert.alert('Not exported', plainError(e)); }
    setBusy(false);
  };

  const changeAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('No access to photos', 'Allow it in your phone’s settings to change your picture.'); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7,
    });
    if (res.canceled || !res.assets?.length) return;
    setBusy(true);
    try { await uploadAvatar(user.id, res.assets[0]); reload(); }
    catch (e) { Alert.alert('Picture not changed', failureText(e)); }
    setBusy(false);
  };

  const resend = async () => {
    const { error } = await resendVerification();
    Alert.alert(error ? 'Not sent' : 'Email sent', error ? 'Please try again in a minute.' : 'Open the link in your inbox to confirm your address.');
  };

  const confirmDeleteData = () =>
    Alert.alert('Delete everything you’ve entered?', 'Accounts, entries, bills, budgets, goals and debts all go. You can still sign in. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete everything', style: 'destructive', onPress: async () => {
          setBusy(true);
          try { await deleteAllData(user.id); bump(); show('Everything is deleted'); }
          catch (e) { Alert.alert('Not everything was deleted', failureText(e)); }
          setBusy(false);
        },
      },
    ]);

  const confirmDeleteAccount = () =>
    Alert.alert('Delete account?', 'Your account and everything in it are deleted, and you are signed out. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete my account', style: 'destructive', onPress: async () => {
          setBusy(true);
          const { error, warning } = await deleteAccount();
          setBusy(false);
          if (error) Alert.alert('Account not deleted', failureText(error));
          // The account is gone either way, but a store subscription is not --
          // say so before the sign-out navigates away, or they keep paying.
          else if (warning) Alert.alert('Account deleted', warning);
          // On success the auth listener signs the user out and navigates away.
        },
      },
    ]);

  // Option pickers share one ActionSheet (Alert menus cap at 3 buttons on Android).
  const [picker, setPicker] = useState(null); // 'theme' | 'dateFormat' | 'startOfWeek'
  const PICKERS = {
    theme: {
      title: 'Appearance',
      options: [
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' },
        { label: 'Same as this phone', value: 'system' },
      ],
      current: settings.theme || 'dark',
      apply: (v) => save({ theme: v }),
    },
    dateFormat: {
      title: 'Date format',
      options: [
        { label: 'Month first: 12/31/2026', value: 'MM/DD/YYYY' },
        { label: 'Day first: 31/12/2026', value: 'DD/MM/YYYY' },
        { label: 'Year first: 2026-12-31', value: 'YYYY-MM-DD' },
      ],
      current: settings.dateFormat,
      apply: (v) => save({ dateFormat: v }),
    },
    startOfWeek: {
      title: 'Week starts on',
      options: [
        { label: 'Sunday', value: 'sunday' },
        { label: 'Monday', value: 'monday' },
      ],
      current: settings.startOfWeek || 'sunday',
      apply: (v) => setStartOfWeek(v),
    },
  };
  const save = (patch) => tryWrite(async () => { const res = await updateSetting(patch); if (res?.error) throw res.error; }, 'Not saved');
  const activePicker = picker ? PICKERS[picker] : null;

  const themeLabel = { light: 'Light', dark: 'Dark', system: 'Same as phone' }[settings.theme] || 'Dark';

  const contactSupport = () =>
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('SafeSpend support')}&body=${encodeURIComponent(`\n\nApp version ${version}`)}`)
      .catch(() => Alert.alert('No email app', `Reach us at ${SUPPORT_EMAIL}`));
  const shareApp = () =>
    Share.share({ message: 'I use SafeSpend to see what I can spend after bills and savings: https://gosafespend.com' }).catch(() => {});

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 10 }}>
      <View style={{ backgroundColor: c('surface'), borderWidth: 1, borderColor: c('border'), borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={changeAvatar} disabled={busy} accessibilityRole="button" accessibilityLabel="Change your picture">
          <View>
            <Avatar uri={avatarUrl} initials={initials} size={60} radius={20} />
            {busy ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}><ActivityIndicator color="#fff" size="small" /></View> : null}
          </View>
          <View style={{ position: 'absolute', bottom: -4, right: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: c('surfaceSecondary'), borderWidth: 2, borderColor: c('surface'), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="camera" size={12} color={c('fg')} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{name}</Text>
          <Text style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{email}</Text>
          <Text style={{ fontSize: 13, fontFamily: ff.med, color: isEmailVerified ? c('income') : c('warning'), marginTop: 2 }}>{isEmailVerified ? 'Email confirmed' : 'Email not confirmed'}</Text>
        </View>
      </View>

      <SectionHeader title="You" />
      <Card padded={false}>
        <SettingRow icon="userCircle" label="Name" value={name} arrow onPress={() => setNameOpen(true)} />
        {!isEmailVerified ? <SettingRow icon="mail" iconColor={c('warning')} label="Confirm your email" hint="Send the link again" arrow onPress={resend} /> : null}
        <SettingRow icon="star" label="Your plan" value={isPremium ? 'Premium' : plan || undefined} arrow last onPress={() => presentPaywall('settings')} />
      </Card>

      <SectionHeader title="How it looks" />
      <Card padded={false}>
        <SettingRow icon="dollarSign" label="Currency" value={settings.currency} arrow onPress={() => setCurrencyOpen(true)} />
        <SettingRow icon="sun" label="Appearance" value={themeLabel} arrow onPress={() => setPicker('theme')} />
        <SettingRow icon="mapPin" label="Country" value={country ? countryLabel(country) : 'Not set'} arrow onPress={() => setCountryOpen(true)} />
        <SettingRow icon="calendar" label="Dates" value={formatDate(todayISO(), 'numeric')} arrow onPress={() => setPicker('dateFormat')} />
        <SettingRow icon="calendar" label="Week starts on" value={settings.startOfWeek === 'monday' ? 'Monday' : 'Sunday'} arrow onPress={() => setPicker('startOfWeek')} />
        <ToggleRow icon="dollarSign" label="Show cents" on={settings.showCents} onPress={() => setShowCents(!settings.showCents)} last />
      </Card>

      {onOpenSub ? (
        <>
          <SectionHeader title="Reminders" />
          <Card padded={false}><SettingRow icon="bell" label="Notifications" hint="Bills, budgets and your week" arrow last onPress={() => onOpenSub('notifs')} /></Card>
        </>
      ) : null}

      <SectionHeader title="Privacy and sign-in" />
      <Card padded={false}>
        <ToggleRow icon="eyeOff" label="Hide amounts" hint="For when someone can see your screen" on={settings.hideBalances} onPress={() => setHideBalances(!settings.hideBalances)} />
        {lockSupported ? <ToggleRow icon="lock" label="App lock" hint={`Ask for ${BIOMETRIC_LABEL} when you open the app`} on={lockEnabled} onPress={() => setLockEnabled(!lockEnabled)} /> : null}
        {provider === 'email' ? <SettingRow icon="key" label="Change password" arrow onPress={() => setPwOpen(true)} /> : null}
        <SettingRow icon="shield" label="Two-step sign-in" hint="A code from an app, as well as your password" arrow onPress={() => setMfaOpen(true)} />
        <SettingRow icon="userCircle" label="Ways to sign in" value={waysIn(user, provider)} arrow onPress={() => setSocialOpen(true)} />
        <SettingRow icon="smartphone" label="Where you’re signed in" arrow last onPress={() => setSessionsOpen(true)} />
      </Card>

      <SectionHeader title="Your data" />
      <Card padded={false}>
        <SettingRow icon="receipt" label="Import from a bank file" hint="PDF, photo, CSV or Excel" arrow onPress={() => requireWrite('import', () => setFilesOpen(true))} />
        <SettingRow icon="share" label="Export for a spreadsheet" hint="Your income and spending as CSV" arrow onPress={() => runExport(exportTransactionsCSV)} />
        <SettingRow icon="share" label="Save a backup" hint="Everything, as one file" arrow onPress={() => runExport(exportJSON)} />
        <SettingRow icon="repeat" label="Restore a backup" arrow last onPress={() => requireWrite('import', () => setImportOpen(true))} />
      </Card>

      <SectionHeader title="Help" />
      <Card padded={false}>
        <SettingRow icon="mail" label="Email us" hint={SUPPORT_EMAIL} arrow onPress={contactSupport} />
        {onReplayTour ? <SettingRow icon="lightbulb" label="See the tour again" arrow onPress={onReplayTour} /> : null}
        <SettingRow icon="share" label="Tell a friend" arrow onPress={shareApp} />
        <SettingRow icon="lock" label="Privacy policy" arrow onPress={() => Linking.openURL(PRIVACY_URL)} />
        <SettingRow icon="book" label="Terms of service" arrow onPress={() => Linking.openURL(TERMS_URL)} />
        <SettingRow icon="info" label="Version" value={version} last />
      </Card>

      <SectionHeader title="Delete" />
      <Card padded={false}>
        <SettingRow icon="trash" label="Delete everything I entered" hint="Keeps your account" danger arrow onPress={confirmDeleteData} />
        <SettingRow icon="trash" label="Delete my account" danger arrow last onPress={confirmDeleteAccount} />
      </Card>

      <ChangePasswordSheet open={pwOpen} onClose={() => setPwOpen(false)} />
      <EditNameSheet open={nameOpen} initialName={realName} onClose={() => setNameOpen(false)} onSaved={reload} />
      <CurrencySheet open={currencyOpen} onClose={() => setCurrencyOpen(false)} />
      <CountrySheet open={countryOpen} current={country} onSelect={setCountry} onClose={() => setCountryOpen(false)} />
      <SessionsSheet open={sessionsOpen} onClose={() => setSessionsOpen(false)} />
      <MFASetupSheet open={mfaOpen} onClose={() => setMfaOpen(false)} />
      <ImportWizard open={filesOpen} onClose={() => setFilesOpen(false)} categories={catData.expense} currency={settings.currency} country={country} />
      <SocialAccountsSheet open={socialOpen} onClose={() => setSocialOpen(false)} />
      <ImportSheet open={importOpen} onClose={() => setImportOpen(false)} />
      <ActionSheet
        open={!!activePicker}
        title={activePicker?.title}
        onClose={() => setPicker(null)}
        options={activePicker ? activePicker.options.map((o) => ({
          label: o.label,
          selected: o.value === activePicker.current,
          onPress: () => activePicker.apply(o.value),
        })) : []}
      />
    </View>
  );
}
