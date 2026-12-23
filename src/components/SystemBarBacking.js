import React from 'react';
import { View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c } from '../theme/tokens';

/**
 * Android's three buttons need something behind them on screens that scroll
 * under them and have no tab bar. The thin gesture bar does not.
 */
export default function SystemBarBacking() {
  const { bottom } = useSafeAreaInsets();
  if (Platform.OS !== 'android' || bottom < 40) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bottom, backgroundColor: c('bg', 0.94) }} />;
}
