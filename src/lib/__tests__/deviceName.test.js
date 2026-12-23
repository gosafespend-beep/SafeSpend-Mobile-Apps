jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34, constants: { Release: '14' } } }), { virtual: true });
import { deviceLabel, appUserAgent } from '../deviceName';

test('devices are named the way people say it', () => {
  expect(deviceLabel('PC / Windows 10 / Chrome 140.0.0.0')).toBe('Chrome on Windows 10');
  expect(deviceLabel('Mobile / iOS 18.1 / Safari 18.1')).toBe('Safari on iOS 18.1');
  expect(deviceLabel('Mobile / Android 14 / Unknown Browser')).toBe('SafeSpend app on Android 14');
  expect(deviceLabel('PC / Unknown OS / Unknown Browser')).toBe('SafeSpend app on a phone');
  expect(deviceLabel(undefined)).toBe('SafeSpend app on a phone');
});

test('the server can read what the app says it is', () => {
  // The two patterns list-sessions uses.
  expect(appUserAgent()).toMatch(/Android (\d+(\.\d+)?)/i);
  expect(appUserAgent()).toMatch(/Android.*Mobile/i);
  expect(appUserAgent()).not.toMatch(/Safari|Chrome|Mac OS/i);
});
