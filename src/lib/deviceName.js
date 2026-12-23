import { Platform } from 'react-native';

/** How the app introduces itself to the server, in the form its reader knows. */
export function appUserAgent() {
  const v = Platform.Version;
  return Platform.OS === 'ios'
    ? `SafeSpend (iPhone; iPhone OS ${String(v).split('.').concat('0').slice(0, 2).join('_')}) Mobile`
    : `SafeSpend (Android ${Platform.constants?.Release || v}) Mobile`;
}

/**
 * The server says "PC / Windows 10 / Chrome 140.0.0.0". People say "Chrome on
 * Windows 10". Phones that signed in with an older version of the app could not
 * be recognised and came back as unknown on both counts.
 */
export function deviceLabel(raw) {
  const [, os = '', browser = ''] = String(raw || '').split('/').map((s) => s.trim());
  const system = /unknown/i.test(os) ? '' : os;
  const name = !browser || /unknown/i.test(browser) ? '' : browser.replace(/\s[\d.]+$/, '');
  if (!name) return system ? `SafeSpend app on ${system}` : 'SafeSpend app on a phone';
  return system ? `${name} on ${system}` : name;
}
