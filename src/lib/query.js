/**
 * Reads that can tell "nothing there" from "could not load".
 *
 * supabase-js does not throw when a request fails: it resolves with
 * `{ data: null, error }`. Code that reads only `data` turns a lost connection
 * into an empty account, which is how the dashboard came to show $0.00 and save
 * those zeros as the offline copy. Every screen-level read goes through
 * queryAll(), which throws instead, so callers keep the last good numbers.
 *
 * It also knows whether the last read worked and whether any are still running,
 * so the shell can show an honest offline notice and a refresh spinner that
 * lasts as long as the refresh does.
 */

/** True when an error looks like a lost connection (vs a real 4xx/5xx). */
export function isNetworkError(e) {
  const msg = String(e?.message || e || '').toLowerCase();
  return (
    e?.name === 'FunctionsFetchError' || // an edge function that could not be reached
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('network error') ||
    msg.includes('internet connection') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    e?.name === 'TypeError' // RN throws TypeError on fetch when offline
  );
}

/** An Error whose message we wrote ourselves, as a sentence for a person. */
const isOurs = (e) => e instanceof Error && e.name === 'Error' && !!e.message && !e.code && e.status === undefined && e.details === undefined;

/**
 * What to show when something failed: our own sentence if there is one, never
 * the server's wording ("new row violates row-level security…").
 */
export function plainError(e, {
  offline = 'No connection. Check it and try again.',
  other = 'Something went wrong on our side. Please try again.',
} = {}) {
  if (isNetworkError(e)) return offline;
  return isOurs(e) ? e.message : other;
}

let state = { offline: false };
let running = 0;
let failures = 0;
const listeners = new Set();
let idleWaiters = [];

const setOffline = (offline) => {
  if (state.offline === offline) return;
  state = { offline };
  listeners.forEach((l) => l());
};

export const netStatus = {
  get: () => state,
  subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
};

const toError = (e) => {
  if (e instanceof Error) return e;
  const err = new Error(e?.message || 'Request failed');
  err.code = e?.code || 'server';
  return err;
};

/** Promise.all for Supabase queries that throws on the first failed one. */
export async function queryAll(queries) {
  running += 1;
  try {
    const results = await Promise.all(queries);
    const failed = results.find((r) => r && r.error);
    if (failed) throw toError(failed.error);
    setOffline(false);
    return results;
  } catch (e) {
    failures += 1;
    if (isNetworkError(e)) setOffline(true);
    throw e;
  } finally {
    running -= 1;
    if (running === 0) { const w = idleWaiters; idleWaiters = []; w.forEach((f) => f()); }
  }
}

/** One query, same rules. Resolves to its data. */
export async function queryOne(query) {
  const [res] = await queryAll([query]);
  return res?.data ?? null;
}

/** For writes: throw when Supabase reports an error instead of ignoring it. */
export async function mustSucceed(query) {
  const res = await query;
  if (res?.error) throw toError(res.error);
  return res;
}

/**
 * Run `start` (which kicks off reloads) and wait for the reads to settle.
 * Resolves to true only when none of them failed.
 */
export async function settleReads(start, { max = 12000, grace = 120 } = {}) {
  const before = failures;
  start();
  await new Promise((r) => setTimeout(r, grace)); // let effects start their reads
  if (running > 0) {
    await Promise.race([
      new Promise((r) => idleWaiters.push(r)),
      new Promise((r) => setTimeout(r, max)),
    ]);
  }
  return failures === before && running === 0;
}

/**
 * Every row of a query, not just the first page.
 *
 * The API returns at most 1,000 rows per request. Balances are summed from the
 * whole ledger, so past that point they would silently be wrong. `make` builds
 * a fresh query each time because a Supabase builder can only be run once.
 */
export async function allRows(make, pageSize = 1000) {
  const rows = [];
  for (let page = 0; page < 200; page++) {
    const from = page * pageSize;
    const { data, error } = await make().order('id', { ascending: true }).range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return { data: rows, error: null };
}
