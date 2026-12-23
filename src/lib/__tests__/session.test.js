/** Starting up without a connection, and requests that never answer. */
import { readClaims, owesCode, guardedFetch, timeLimit } from '../session';

const token = (claims) => ['{}', JSON.stringify(claims), 'x'].map((p) => Buffer.from(p).toString('base64url')).join('.');
const withFactor = [{ status: 'verified' }];

test('reads the claims, accents included', () => {
  expect(readClaims(token({ aal: 'aal1', name: 'Wanjirũ 🙂' }))).toEqual({ aal: 'aal1', name: 'Wanjirũ 🙂' });
  expect(readClaims('nonsense')).toBeNull();
  expect(readClaims(undefined)).toBeNull();
});

test('asks for a code only when one is owed, and when unsure', () => {
  expect(owesCode({ access_token: token({ aal: 'aal1' }), user: { factors: withFactor } })).toBe(true);
  expect(owesCode({ access_token: token({ aal: 'aal2' }), user: { factors: withFactor } })).toBe(false);
  expect(owesCode({ access_token: token({ aal: 'aal1' }), user: { factors: [] } })).toBe(false);
  expect(owesCode({ access_token: 'broken', user: { factors: withFactor } })).toBe(true);
  expect(owesCode(null)).toBe(false);
});

describe('guardedFetch', () => {
  const url = 'https://x.supabase.co/rest/v1/expenses';
  const as = (key) => ({ headers: new Headers({ Authorization: `Bearer ${key}` }) });
  test('never reads as a stranger while signed in', async () => {
    const fetch = jest.fn().mockResolvedValue('ok');
    const f = guardedFetch({ fetch, publicKey: 'pub', isSignedIn: () => true });
    await expect(f(url, as('pub'))).rejects.toThrow('Network request failed');
    expect(fetch).not.toHaveBeenCalled();
    await expect(f(url, as('mine'))).resolves.toBe('ok');
    await expect(f('https://x.supabase.co/auth/v1/token', as('pub'))).resolves.toBe('ok');
  });
  test('the public key is fine before signing in', async () => {
    await expect(guardedFetch({ fetch: async () => 'ok', publicKey: 'pub', isSignedIn: () => false })(url, as('pub'))).resolves.toBe('ok');
  });
  test('gives up on a connection that never answers', async () => {
    jest.useFakeTimers();
    const fetch = (_, { signal }) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new Error('Aborted'))));
    const p = expect(guardedFetch({ fetch, publicKey: 'pub', isSignedIn: () => false })(url)).rejects.toThrow('timed out');
    jest.advanceTimersByTime(timeLimit(url) + 1);
    await p;
    jest.useRealTimers();
  });
});
