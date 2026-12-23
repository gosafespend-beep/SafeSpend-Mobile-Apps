import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, AppState, Linking } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Card, SectionHeader, Toggle, Button } from '../components';
import { ErrorState } from '../components/ErrorState';
import { ScreenSkeleton } from '../components/Skeleton';
import { useNotificationPrefs } from '../hooks/useNotificationPrefs';
import { useAuth } from '../contexts/AuthContext';
import { tryWrite } from '../lib/confirm';
import { hasNotificationPermission, requestNotifPermission, syncNotifications } from '../lib/notifications';

// Each row is one notification_preferences column.
const SECTIONS = [
  { title: 'On this phone', rows: [
    { id: 'bill_reminders', label: 'Bills', hint: 'The day before one is due' },
    { id: 'budget_alerts', label: 'Budgets', hint: 'When you get close to a limit, or pass it' },
    { id: 'weekly_summary', label: 'Your week', hint: 'A short look back, once a week' },
  ] },
  { title: 'By email', rows: [{ id: 'marketing_emails', label: 'News and offers', hint: 'What’s new in SafeSpend, now and then' }] },
];

export default function NotificationsScreen() {
  const { prefs, loaded, error, reload, toggle } = useNotificationPrefs();
  const { user } = useAuth();
  const [allowed, setAllowed] = useState(true);

  // The permission can change in the phone's settings while we are open.
  const check = useCallback(() => { hasNotificationPermission().then(setAllowed).catch(() => {}); }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => sub.remove();
  }, [check]);

  const allow = async () => {
    const ok = await requestNotifPermission();
    setAllowed(ok);
    if (ok) syncNotifications(user?.id).catch(() => {});
    else Linking.openSettings().catch(() => {});
  };
  const onToggle = async (id) => {
    if (await tryWrite(() => toggle(id), 'Not changed') && id !== 'marketing_emails') syncNotifications(user?.id).catch(() => {});
  };

  if (!loaded) return error ? <ErrorState onRetry={reload} /> : <ScreenSkeleton rows={4} hero={false} />;

  return (
    <View style={{ padding: 14, paddingBottom: 28, gap: 8 }}>
      {!allowed ? (
        <Card style={{ borderColor: c('warning', 0.5) }}>
          <Text style={{ fontSize: 15, fontFamily: ff.semi, color: c('fg') }}>Notifications are off for SafeSpend</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2, marginBottom: 12 }}>Your phone blocks them, so nothing below can reach you.</Text>
          <Button size="sm" onPress={allow} style={{ alignSelf: 'flex-start' }}>Allow notifications</Button>
        </Card>
      ) : null}
      {SECTIONS.map((section) => (
        <View key={section.title}>
          <SectionHeader title={section.title} />
          <Card padded={false}>
            {section.rows.map((row, i) => (
              <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, minHeight: 60, borderTopWidth: i ? 1 : 0, borderTopColor: c('border') }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: ff.med, color: c('fg') }}>{row.label}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 19, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 2 }}>{row.hint}</Text>
                </View>
                <Toggle on={prefs[row.id]} label={row.label} onPress={() => onToggle(row.id)} />
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );
}
