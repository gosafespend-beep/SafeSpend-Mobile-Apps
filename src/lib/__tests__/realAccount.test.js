// Found by using the app with a real account, 24 December 2026.
import { realName, callName, shownName, initialsFrom } from '../displayName';
import { planKind, storeFor } from '../planInfo';
import { wholePct } from '../payoff';
import { findSubscriptions } from '../subscriptions';
import { computeHealthScore } from '../healthScore';

describe('what to call someone', () => {
  const email = 'jane.doe@example.com';
  test('an email address is never a name', () => {
    expect(realName({ saved: email, email })).toBe('');
    expect(realName({ saved: 'jane.doe', email })).toBe('');
    expect(realName({ saved: email, meta: { full_name: 'Jane Doe' }, email })).toBe('Jane Doe');
  });
  test('the name they typed wins', () => {
    expect(realName({ saved: ' Jay ', meta: { first_name: 'Jane', last_name: 'Doe' }, email })).toBe('Jay');
    expect(realName({ meta: { first_name: 'Jane', last_name: 'Doe' }, email })).toBe('Jane Doe');
  });
  test('a greeting uses the first name, unless that is only initials', () => {
    expect(['Jane Doe', 'AG Samuel', 'J. Doe', 'Jo', ''].map(callName)).toEqual(['Jane', 'AG Samuel', 'J. Doe', 'Jo', '']);
  });
  test('something is shown when there is no name', () => {
    expect(shownName('', email)).toBe('jane.doe');
    expect(shownName('', '')).toBe('Your account');
    expect([initialsFrom('Jane Q Doe'), initialsFrom('jane.doe'), initialsFrom('Émile'), initialsFrom('')]).toEqual(['JD', 'JD', 'É', '?']);
  });
});

describe('plans', () => {
  test('a store product id becomes a plan', () => {
    expect(['safespend_premium:annual', 'premium_yearly', 'monthly', 'lifetime', null].map(planKind)).toEqual(['annual', 'annual', 'monthly', null, null]);
  });
  test('a plan bought on the web is not a store’s', () => {
    expect(['paystack', null, 'play_store', 'app_store', 'store'].map((p) => storeFor(p, 'Google Play'))).toEqual([null, null, 'Google Play', 'the App Store', 'Google Play']);
  });
});

test('a converted tenth is still 10%, and nearly done is not done', () => {
  const rate = 0.784156;
  expect(wholePct(((30000 * rate - 27000 * rate) / (30000 * rate)) * 100)).toBe(10);
  expect(wholePct(9.99999999)).toBe(10);
  expect(wholePct(99.6)).toBe(99);
});

test('a payment that stopped months ago is not a subscription', () => {
  const rows = ['2026-05-27', '2026-06-27', '2026-07-27'].map((date) => ({ amount: 10, native: 10, currency: 'USD', label: 'Streamly', category: 'Fun', date }));
  expect(findSubscriptions(rows, [], new Date(2026, 7, 5))).toHaveLength(1);
  expect(findSubscriptions(rows, [], new Date(2026, 11, 24))).toHaveLength(0);
});

test('a very long cushion is told in years', () => {
  const line = (liquidAssets) => computeHealthScore({ liquidAssets, avgMonthlyExpense: 100 }).factors[0].detail;
  expect(line(229270)).toBe('Your money covers more than 10 years of spending');
  expect(line(3000)).toBe('Your money covers about 2 years of spending');
  expect(line(550)).toBe('Your money covers about 5.5 months of spending');
});

describe('a saved change shows at once', () => {
  const { editedRow, withEdit } = require('../editedRows');
  const { expenseRow } = require('../txnRows');
  const raw = { id: 'a-1', amount: 150, category: 'Food', note: 'Lunch', date: '2026-12-24', created_at: '2026-12-24T10:00:00Z', account_id: 'k' };
  const row = expenseRow(raw, { currencyOf: { k: 'KES' } });
  const other = { ...row, id: 'e-b', date: '2026-12-20' };
  test('it reads exactly as it will after the refresh', () => {
    const patch = { amount: 275, note: null, date: '2026-12-21', account_id: 'u', category: 'Food', amount_usd: 2 };
    expect(editedRow(row, patch, { currency: 'USD' })).toEqual(expenseRow({ ...raw, ...patch }, { currencyOf: { u: 'USD' } }));
  });
  test('it keeps its place, or leaves with its date', () => {
    expect(withEdit([row, other], { ...row, date: '2026-12-19' }, '2026-12-01', '2027-01-01').map((r) => r.id)).toEqual(['e-b', 'e-a-1']);
    expect(withEdit([row, other], { ...row, date: '2026-11-30' }, '2026-12-01', '2027-01-01').map((r) => r.id)).toEqual(['e-b']);
    expect(withEdit([other], row, '2026-12-01', '2027-01-01')).toEqual([other]);
  });
});
