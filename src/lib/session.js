/** Pure helpers for starting up from the saved sign-in. */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The claims inside a JWT, or null when it cannot be read. */
export function readClaims(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    let bits = 0; let held = 0; let out = '';
    for (const ch of part) {
      const v = B64.indexOf(ch);
      if (v < 0) return null;
      held = (held << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out += `%${((held >> bits) & 255).toString(16).padStart(2, '0')}`; }
    }
    return JSON.parse(decodeURIComponent(out));
  } catch { return null; }
}

/**
 * Whether this person still owes a code from their authenticator app. If the
 * token cannot be read we ask, rather than let someone past.
 */
export function owesCode(session) {
  const on = (session?.user?.factors || []).some((f) => f.status === 'verified');
  return on && readClaims(session.access_token)?.aal !== 'aal2';
}

const LIMITS = [[/\/functions\/v1\//, 60000], [/\/storage\/v1\//, 60000], [/\/auth\/v1\//, 15000]];
/** How long a request may take before we call it a lost connection. */
export const timeLimit = (url) => (LIMITS.find(([re]) => re.test(url)) || [null, 20000])[1];

/**
 * A fetch that gives up, and that never asks for someone's data as a stranger.
 *
 * When a sign-in has expired and cannot be renewed, supabase-js sends the public
 * key instead. The server answers that with "no rows", not an error, and an
 * empty answer looks exactly like an empty account.
 */
export function guardedFetch({ fetch, publicKey, isSignedIn }) {
  return async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const headers = init.headers;
    const auth = headers && (typeof headers.get === 'function' ? headers.get('Authorization') : headers.Authorization);
    if (isSignedIn() && auth === `Bearer ${publicKey}` && !/\/auth\/v1\//.test(url)) throw new TypeError('Network request failed: sign-in not renewed yet');
    const stop = new AbortController();
    const from = init.signal;
    const passOn = () => stop.abort();
    if (from) { if (from.aborted) stop.abort(); else from.addEventListener?.('abort', passOn); }
    let late = false;
    const timer = setTimeout(() => { late = true; stop.abort(); }, timeLimit(url));
    try {
      return await fetch(input, { ...init, signal: stop.signal });
    } catch (e) {
      if (late) throw new TypeError('Network request failed: timed out');
      throw e;
    } finally {
      clearTimeout(timer);
      from?.removeEventListener?.('abort', passOn);
    }
  };
}
