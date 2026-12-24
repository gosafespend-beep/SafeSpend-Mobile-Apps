import { receiptMoney, receiptNote } from '../receiptMoney';
import { convert as raw } from '../fx';

const rates = { USD: 1, GBP: 0.8, KES: 130 };
const convert = (a, f, t) => raw(a, f, t, rates);
const hasRate = (code) => !!rates[code];
const pounds = { id: 'gbp', name: 'Everyday', currency: 'GBP' };
const shillings = { id: 'kes', name: 'Pocket', currency: 'KES' };
const go = (o) => receiptMoney({ amount: 650, currency: 'KES', accounts: [pounds, shillings], accountId: 'gbp', base: 'GBP', convert, hasRate, ...o });
const show = (n, code) => `${code} ${n}`;

test('a shilling receipt is never recorded as pounds', () => {
  expect(go()).toMatchObject({ kind: 'switched', amount: 650, accountId: 'kes' });
  expect(go({ accounts: [pounds] })).toMatchObject({ kind: 'converted', amount: 4, accountId: 'gbp', into: 'GBP' });
  expect(go({ accounts: [], accountId: null })).toMatchObject({ kind: 'converted', amount: 4 });
});

test('an account the person chose is kept, and the amount converted into it', () => {
  expect(go({ picked: true })).toMatchObject({ kind: 'converted', amount: 4, accountId: 'gbp' });
});

test('a matching or unknown currency changes nothing', () => {
  expect(go({ accountId: 'kes' })).toMatchObject({ kind: 'same', amount: 650, accountId: 'kes' });
  expect(go({ currency: null })).toMatchObject({ kind: 'same', amount: 650, accountId: 'gbp' });
  expect(go({ currency: undefined })).toMatchObject({ kind: 'same', amount: 650 });
});

test('with no rate the amount is left empty, not guessed', () => {
  const r = go({ currency: 'JPY' });
  expect(r).toMatchObject({ kind: 'norate', amount: null, accountId: 'gbp' });
  expect(receiptNote(r, { amount: 650, currency: 'JPY' }, show)).toBe('The receipt says JPY 650. We have no rate for JPY, so type what it cost in GBP.');
});

test('the form says what was done', () => {
  const read = { amount: 650, currency: 'KES' };
  expect(receiptNote(go(), read, show)).toBe('This receipt is in KES, so it goes to Pocket. Check it before saving.');
  expect(receiptNote(go({ picked: true }), read, show)).toBe('The receipt says KES 650, about GBP 4 at today’s rate. Check it before saving.');
  expect(receiptNote(go({ accountId: 'kes' }), read, show)).toBe('Filled in from your receipt. Check it before saving.');
});
