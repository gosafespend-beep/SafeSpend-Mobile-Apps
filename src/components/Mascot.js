import React from 'react';
import { Image } from 'react-native';

/**
 * The shield character, outside onboarding.
 *
 * It appears where a person needs steadying or a nudge: empty screens, a tight
 * month, a win, a failed load. Never beside routine numbers. PNG, not WebP:
 * iOS cannot decode WebP here without another image library.
 */
const ART = {
  safe: require('../../assets/mascot/state-safe.png'),
  caution: require('../../assets/mascot/state-caution.png'),
  steady: require('../../assets/mascot/state-steady.png'),
  hello: require('../../assets/mascot/base.png'),
  wallet: require('../../assets/mascot/scene-wallet.png'),
  receipt: require('../../assets/mascot/scene-receipt.png'),
  calendar: require('../../assets/mascot/scene-calendar.png'),
  jar: require('../../assets/mascot/scene-jar.png'),
  card: require('../../assets/mascot/scene-card.png'),
  coffee: require('../../assets/mascot/scene-coffee.png'),
  categories: require('../../assets/mascot/scene-categories.png'),
  proud: require('../../assets/mascot/scene-shield.png'),
};

export default function Mascot({ name = 'hello', height = 120, style }) {
  return (
    <Image
      source={ART[name] || ART.hello}
      resizeMode="contain"
      style={[{ height, width: height * 1.4 }, style]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
