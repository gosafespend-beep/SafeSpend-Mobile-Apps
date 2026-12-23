import React, { useState } from 'react';
import { View, Text, Pressable, Image, Alert } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Badge, SectionHeader, Card, ListRow, Button, LinkButton } from '../components';
import { money } from '../lib/format';
import { useSettings } from '../contexts/SettingsContext';
import { useEntitlement } from '../contexts/EntitlementContext';
import { useRegion } from '../contexts/RegionContext';
import { useAttention } from '../contexts/AttentionContext';
import { countryLabel } from '../lib/countries';
import CountrySheet from '../sheets/CountrySheet';
import ImportMessageSheet from '../sheets/ImportMessageSheet';
import { useProfileInfo } from '../hooks/useProfileInfo';
import { useAccounts } from '../hooks/useAccounts';
import { useNetWorth } from '../hooks/useNetWorth';
import { useDebts } from '../hooks/useDebts';
import { useGoals } from '../hooks/useGoals';

export default function MoreScreen({ onNavigate, onSignOut }) {
  const { settings } = useSettings();
  const { presentPaywall, requireWrite, isPremium } = useEntitlement();
  const { country, setCountry, captureMethods } = useRegion();
  const { items: attention } = useAttention();
  const [countryOpen, setCountryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { name, email, initials, avatarUrl, plan } = useProfileInfo();
  const { data: acctData } = useAccounts();
  const { data: worth } = useNetWorth(); // accounts, other things owned, and debts
  const { total: debtTotal, loaded: debtsLoaded, empty: noDebts } = useDebts();
  const { data: goalData } = useGoals();
  const m0 = (n) => money(n, { currency: settings.currency, cents: false });

  const accounts = acctData?.accounts.length;
  const openGoals = goalData?.goals.filter((g) => !g.done).length;
  const late = attention.filter((x) => x.nav === 'bills').length;
  const soon = captureMethods.filter((x) => x.status !== 'available').map((x) => x.label.toLowerCase());

  const sections = [
    { title: 'Your money', rows: [
      { id: 'accounts', label: 'Accounts', icon: 'wallet', sub: 'Balances and transfers', value: accounts ? String(accounts) : '' },
      { id: 'networth', label: 'Net worth', icon: 'trendingUp', sub: 'Owned minus owed', value: worth ? m0(worth.netWorth) : '' },
      { id: 'debts', label: 'Debts', icon: 'creditCard', sub: 'Loans and paying them off', value: debtsLoaded && !noDebts ? m0(debtTotal) : '' },
    ] },
    { title: 'Plan ahead', rows: [
      { id: 'upcoming', label: 'Upcoming', icon: 'calendar', sub: 'Bills and paydays', value: late ? `${late} to look at` : '' },
      { id: 'goals', label: 'Goals', icon: 'target', sub: 'Saving for something', value: openGoals ? String(openGoals) : '' },
      { id: 'annual', label: 'Year view', icon: 'barChart', sub: 'Budgets month by month' },
      { id: 'coach', label: 'Money coach', icon: 'messageCircle', sub: 'Ask about your own numbers' },
    ] },
    { title: 'App', rows: [
      { id: 'profile', label: 'Settings', icon: 'userCircle', sub: 'Profile, currency, security, your data' },
      { id: 'categories', label: 'Categories', icon: 'tag', sub: 'Names, icons and colours' },
      { id: 'notifs', label: 'Notifications', icon: 'bell', sub: 'What we may tell you about' },
      { id: 'paywall', label: isPremium ? 'Your plan' : 'See plans', icon: 'star', sub: plan || '' },
    ] },
  ];

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 8 }}>
      <Pressable onPress={() => onNavigate('profile')} accessibilityRole="button" accessibilityLabel={`${name}, ${email}. Open settings`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c('border'), backgroundColor: c('surface') }, pressed && { backgroundColor: c('surfaceHover') }]}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c('primary'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {avatarUrl ? <Image source={{ uri: avatarUrl }} style={{ width: 52, height: 52 }} /> : <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: ff.bold, fontSize: 17, color: c('onPrimary') }}>{initials}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 17, fontFamily: ff.semi, color: c('fg') }}>{name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{email}</Text>
        </View>
        {plan ? <Badge variant={isPremium ? 'primary' : 'default'}>{isPremium ? 'Premium' : plan}</Badge> : null}
      </Pressable>

      {sections.map((section) => (
        <View key={section.title}>
          <SectionHeader title={section.title} />
          <Card padded={false}>
            {section.rows.map((r, i) => (
              <ListRow key={r.id} icon={r.icon} iconColor={c('primary')} title={r.label} subtitle={r.sub} right={r.value || undefined} last={i === section.rows.length - 1}
                onPress={() => (r.id === 'paywall' ? presentPaywall('settings') : onNavigate(r.id))} />
            ))}
          </Card>
        </View>
      ))}

      <View>
        <SectionHeader title="Faster ways to add" action={<LinkButton onPress={() => setCountryOpen(true)} label={`Country: ${countryLabel(country)}. Change`}>{countryLabel(country)}</LinkButton>} />
        <Card padded={false}>
          <ListRow icon="messageCircle" iconColor={c('primary')} title="Paste a bank message" subtitle="We fill in the details" onPress={() => requireWrite('import_message', () => setImportOpen(true))} last />
        </Card>
        {soon.length ? <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), padding: 8 }}>{`Planned for ${countryLabel(country)}: ${soon.join(', ')}.`}</Text> : null}
      </View>

      <Button block variant="outline" style={{ marginTop: 12, color: c('expense') }} onPress={() => Alert.alert('Sign out?', 'Your entries stay in your account.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: onSignOut }])}>Sign out</Button>

      <CountrySheet open={countryOpen} current={country} onSelect={setCountry} onClose={() => setCountryOpen(false)} />
      <ImportMessageSheet open={importOpen} onClose={() => setImportOpen(false)} />
    </View>
  );
}
