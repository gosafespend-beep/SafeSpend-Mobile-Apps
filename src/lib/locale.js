import { NativeModules, Platform } from 'react-native';

// Region → currency for the 18 currencies SafeSpend supports. Eurozone members
// all map to EUR. Anything unmapped falls back to USD.
const REGION_TO_CURRENCY = {
  US: 'USD', GB: 'GBP', KE: 'KES', NG: 'NGN', ZA: 'ZAR', IN: 'INR',
  CA: 'CAD', AU: 'AUD', NZ: 'AUD', JP: 'JPY', CN: 'CNY', HK: 'CNY',
  CH: 'CHF', LI: 'CHF', MX: 'MXN', BR: 'BRL', KR: 'KRW', AE: 'AED',
  SG: 'SGD', PH: 'PHP',
  // Eurozone
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR',
  PT: 'EUR', AT: 'EUR', BE: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR',
  SI: 'EUR', LU: 'EUR', LV: 'EUR', LT: 'EUR', EE: 'EUR', CY: 'EUR', MT: 'EUR',
};

// Zero-dependency device locale (avoids pulling in expo-localization / a native
// rebuild). Android exposes it on I18nManager; iOS on SettingsManager.
function rawLocale() {
  try {
    if (Platform.OS === 'android') {
      // Under the New Architecture constants only come from getConstants().
      const m = NativeModules.I18nManager;
      return m?.localeIdentifier || m?.getConstants?.()?.localeIdentifier || '';
    }
    const m = NativeModules.SettingsManager;
    const s = m?.settings || m?.getConstants?.()?.settings;
    return s?.AppleLocale || (s?.AppleLanguages && s.AppleLanguages[0]) || '';
  } catch {
    return '';
  }
}

// Where the phone's clock is set. Many phones outside Britain and America run in
// "English (UK)" or "English (US)", so the clock says more than the language.
const ZONE_TO_REGION = {
  'Africa/Nairobi': 'KE', 'Africa/Lagos': 'NG', 'Africa/Johannesburg': 'ZA', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG',
  'Africa/Kigali': 'RW', 'Africa/Accra': 'GH', 'Africa/Addis_Ababa': 'ET', 'Africa/Cairo': 'EG', 'Africa/Casablanca': 'MA',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Manila': 'PH', 'Asia/Jakarta': 'ID',
  'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Bangkok': 'TH', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG',
  'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Lisbon': 'PT', 'Europe/Athens': 'GR',
  'Europe/Helsinki': 'FI', 'Europe/Zurich': 'CH', 'Pacific/Auckland': 'NZ', 'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Phoenix': 'US', 'America/Los_Angeles': 'US',
  'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Detroit': 'US', 'America/Bogota': 'CO', 'America/Santiago': 'CL',
};

/** The country a time zone belongs to, or '' if it is shared or unknown. */
export function regionForZone(zone) {
  if (/^Australia\//.test(zone || '')) return 'AU';
  if (/^America\/Argentina\/|^America\/Buenos_Aires$/.test(zone || '')) return 'AR';
  return ZONE_TO_REGION[zone] || '';
}

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

/** Best-effort ISO region (e.g. "KE") from the phone's clock, then its language, or ''. */
export function deviceRegion() {
  const here = regionForZone(deviceZone());
  if (here) return here;
  const loc = rawLocale().replace(/-/g, '_'); // "en_KE" | "en_KE_#..." | "en"
  const m = loc.match(/_([A-Za-z]{2})(?:[_#]|$)/);
  return m ? m[1].toUpperCase() : '';
}

/**
 * Guess a supported currency code from the device region, defaulting to USD.
 * Pass the supported-code list to guarantee we never return an unlisted code.
 */
export function guessCurrency(supportedCodes) {
  const code = REGION_TO_CURRENCY[deviceRegion()];
  if (code && (!supportedCodes || supportedCodes.includes(code))) return code;
  return 'USD';
}

const MONTH_FIRST = ['US', 'PH'];
const YEAR_FIRST = ['CN', 'JP', 'KR', 'TW', 'HU', 'LT'];

/** How dates are usually written where this phone is. */
export function guessDateFormat() {
  const region = deviceRegion();
  if (YEAR_FIRST.includes(region)) return 'YYYY-MM-DD';
  return !region || MONTH_FIRST.includes(region) ? 'MM/DD/YYYY' : 'DD/MM/YYYY';
}

/**
 * The saved date format. A new account's row holds "MM/dd/yyyy", a spelling only
 * the database's default uses, so it means nobody has chosen yet.
 */
export function dateFormatFrom(saved) {
  return !saved || saved === 'MM/dd/yyyy' ? guessDateFormat() : String(saved).toUpperCase();
}
