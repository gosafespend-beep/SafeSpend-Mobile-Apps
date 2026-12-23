import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { c, ff } from '../theme/tokens';
import { Button } from '../components';
import Mascot from '../components/Mascot';
import { useAppLock, BIOMETRIC_LABEL } from '../contexts/AppLockContext';

/** Full-screen biometric gate shown when app-lock is enabled and the app is locked. */
export default function LockScreen({ topInset = 0 }) {
  const { unlock } = useAppLock();
  const [tried, setTried] = useState(false);

  useEffect(() => {
    // Prompt immediately on appear.
    (async () => { await unlock(); setTried(true); })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={{ flex: 1, backgroundColor: c('bg'), alignItems: 'center', justifyContent: 'center', paddingTop: topInset, paddingHorizontal: 32 }}>
      <Mascot name="proud" height={150} />
      <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: ff.bold, color: c('fg'), letterSpacing: -0.3, marginTop: 18 }}>SafeSpend is locked</Text>
      <Text style={{ fontSize: 15, lineHeight: 22, fontFamily: ff.reg, color: c('fgMuted'), marginTop: 6, textAlign: 'center' }}>
        {`Use ${BIOMETRIC_LABEL} to open it.`}
      </Text>
      {tried ? (
        <View style={{ marginTop: 24, alignSelf: 'stretch' }}>
          <Button block size="lg" onPress={unlock}>Unlock</Button>
        </View>
      ) : null}
    </View>
  );
}
