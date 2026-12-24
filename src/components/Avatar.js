import React, { useState, useEffect } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { c, ff } from '../theme/tokens';

/** Someone's picture. The initials stay underneath, so a slow or missing
 *  picture is never an empty square. */
export default function Avatar({ uri, initials, size = 52, radius = 16 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: c('primary'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: ff.bold, fontSize: Math.round(size * 0.35), color: c('onPrimary') }}>{initials}</Text>
      {uri && !failed ? <Image source={{ uri }} onError={() => setFailed(true)} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}
