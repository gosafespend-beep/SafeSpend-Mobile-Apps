import React, { useState, useEffect, useSyncExternalStore } from 'react';
import { View, Text, Alert } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Icon, LinkButton } from './index';
import { useAuth } from '../contexts/AuthContext';
import { bumpRefresh } from '../contexts/RefreshContext';
import { netStatus } from '../lib/query';
import { onQueueChange, pendingCount, rejectedEntries, clearRejected, retryRejected } from '../lib/writeQueue';

const things = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/**
 * One line under the header when something is not normal: no connection, entries
 * still waiting on this phone, or entries the server would not take. Otherwise
 * nothing. Entries used to be dropped without a word after "saved offline".
 */
export default function StatusStrip() {
  const { user } = useAuth();
  const uid = user?.id;
  const { offline } = useSyncExternalStore(netStatus.subscribe, netStatus.get);
  const [waiting, setWaiting] = useState(0);
  const [refused, setRefused] = useState([]);

  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    const read = async () => {
      const [n, r] = await Promise.all([pendingCount(uid), rejectedEntries(uid)]);
      if (live) { setWaiting(n); setRefused(r); }
    };
    read();
    const stop = onQueueChange(read);
    return () => { live = false; stop(); };
  }, [uid]);

  const review = () => {
    const rows = refused.flatMap((e) => e.rows);
    const names = rows.slice(0, 5).map((r) => `• ${r.note || r.description || r.category || r.source || 'Entry'}: ${r.amount}`).join('\n');
    Alert.alert(
      `${things(refused.length)} couldn’t be saved`,
      `${names}${rows.length > 5 ? `\nand ${rows.length - 5} more` : ''}\n\n${refused[0]?.reason || ''}`.trim(),
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Delete them', style: 'destructive', onPress: () => clearRejected(uid) },
        { text: 'Try again', onPress: () => retryRejected(uid).then((n) => { if (n) bumpRefresh(); }) },
      ],
    );
  };

  if (!offline && !refused.length && !waiting) return null;
  const problem = !offline && refused.length > 0;
  const text = offline
    ? `No connection. Showing what was saved last${waiting ? `, with ${things(waiting)} waiting to sync` : ''}.`
    : problem ? `${things(refused.length)} couldn’t be saved.` : `${things(waiting)} waiting to sync.`;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c('surfaceSecondary'), borderBottomWidth: 1, borderBottomColor: c('border') }}>
      <Icon name={problem ? 'alertTriangle' : 'refresh'} size={15} color={problem ? c('expense') : c('warning')} />
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, fontFamily: ff.med, color: c('fg') }}>{text}</Text>
      {problem ? <LinkButton onPress={review}>Review</LinkButton> : null}
    </View>
  );
}
