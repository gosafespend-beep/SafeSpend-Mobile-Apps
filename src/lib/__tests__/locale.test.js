/** Guessing the country and currency on first launch. */
jest.mock('react-native', () => ({ Platform: { OS: 'android' }, NativeModules: { I18nManager: { getConstants: () => ({ localeIdentifier: 'en_GB' }) } } }), { virtual: true });
import { deviceRegion, regionForZone, guessCurrency, dateFormatFrom } from '../locale';

const inZone = (timeZone, fn) => { const real = Intl.DateTimeFormat; Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ timeZone }) }); try { return fn(); } finally { Intl.DateTimeFormat = real; } };

test('a Kenyan phone set to English (UK) is offered shillings', () => {
  expect(inZone('Africa/Nairobi', deviceRegion)).toBe('KE');
  expect(inZone('Africa/Nairobi', () => guessCurrency(['USD', 'GBP', 'KES']))).toBe('KES');
});
test('an unknown clock falls back to the language', () => {
  expect(inZone('Etc/UTC', deviceRegion)).toBe('GB');
  expect(regionForZone('Australia/Perth')).toBe('AU');
  expect(regionForZone('')).toBe('');
});
test('dates follow the country until someone chooses', () => {
  expect(inZone('Africa/Nairobi', () => dateFormatFrom('MM/dd/yyyy'))).toBe('DD/MM/YYYY');
  expect(inZone('America/Chicago', () => dateFormatFrom('MM/dd/yyyy'))).toBe('MM/DD/YYYY');
  expect(inZone('Asia/Tokyo', () => dateFormatFrom(null))).toBe('YYYY-MM-DD');
  // A choice is kept, wherever they are.
  expect(inZone('Africa/Nairobi', () => dateFormatFrom('MM/DD/YYYY'))).toBe('MM/DD/YYYY');
});
