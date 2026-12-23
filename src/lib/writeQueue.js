import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { isNetworkError } from './query';

/**
 * Offline write queue. When a Supabase insert fails because the device is
 * offline, we stash the row(s) locally and replay them when connectivity
 * returns (app foreground, or after any successful write). Pairs with the
 * read-cache (lib/cache.js) so the app is usable end-to-end without a network.
 *
 * Scope: inserts only (the common offline action — logging a transaction).
 * Queue entries: { id, table, rows: [...] }.
 */
const keyFor = (userId) => `write-queue:${userId}`;

const rejectedKeyFor = (userId) => `write-queue-rejected:${userId}`;

// Lets the shell show "2 entries waiting to sync" without polling storage.
const listeners = new Set();
export const onQueueChange = (l) => { listeners.add(l); return () => listeners.delete(l); };
const notify = () => listeners.forEach((l) => l());

export { isNetworkError };

async function readQueue(userId) {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function writeQueueRaw(userId, queue) {
  try { await AsyncStorage.setItem(keyFor(userId), JSON.stringify(queue)); } catch { /* noop */ }
  notify();
}

/** Add an insert to the queue. `rows` is a single row object or an array. */
export async function enqueueInsert(userId, table, rows) {
  if (!userId) return;
  const queue = await readQueue(userId);
  queue.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, table, rows: Array.isArray(rows) ? rows : [rows] });
  await writeQueueRaw(userId, queue);
}

export async function pendingCount(userId) {
  if (!userId) return 0;
  return (await readQueue(userId)).length;
}

/**
 * Entries the server refused after the person was told "saved offline". They
 * used to be deleted without a word; now they are kept so the app can show what
 * was lost and offer to try again or discard.
 */
export async function rejectedEntries(userId) {
  if (!userId) return [];
  try { return JSON.parse((await AsyncStorage.getItem(rejectedKeyFor(userId))) || '[]'); } catch { return []; }
}

export async function clearRejected(userId) {
  await AsyncStorage.removeItem(rejectedKeyFor(userId)).catch(() => {});
  notify();
}

/** Put refused entries back in the queue and try them again. */
export async function retryRejected(userId) {
  const rejected = await rejectedEntries(userId);
  if (!rejected.length) return 0;
  const queue = await readQueue(userId);
  await writeQueueRaw(userId, [...queue, ...rejected.map(({ reason, ...e }) => e)]);
  await clearRejected(userId);
  return flushQueue(userId);
}

// Concurrency guard: flush is triggered from several places (sign-in effect,
// every AppState→active, post-save). Two overlapping flushes would both read
// the queue before either clears it and insert the SAME rows twice — duplicate
// transactions. One in-flight flush at a time; latecomers no-op.
let flushing = false;

/**
 * Replay queued inserts oldest-first. Stops at the first network failure and
 * keeps the rest queued. Returns the number of entries successfully synced.
 */
export async function flushQueue(userId) {
  if (!userId || flushing) return 0;
  flushing = true;
  try {
    return await flushQueueInner(userId);
  } finally {
    flushing = false;
  }
}

async function flushQueueInner(userId) {
  let queue = await readQueue(userId);
  if (!queue.length) return 0;
  let synced = 0;
  const remaining = [];
  const rejected = [];
  for (let i = 0; i < queue.length; i++) {
    const entry = queue[i];
    try {
      const { error } = await supabase.from(entry.table).insert(entry.rows);
      if (error) {
        // A real server rejection must not block later entries, so it leaves the
        // queue, but it is set aside for the person to see rather than dropped.
        if (isNetworkError(error)) { remaining.push(...queue.slice(i)); break; }
        rejected.push({ ...entry, reason: error.message });
      } else {
        synced += 1;
      }
    } catch (e) {
      if (isNetworkError(e)) { remaining.push(...queue.slice(i)); break; }
      rejected.push({ ...entry, reason: e?.message });
    }
  }
  if (rejected.length) {
    const before = await rejectedEntries(userId);
    await AsyncStorage.setItem(rejectedKeyFor(userId), JSON.stringify([...before, ...rejected])).catch(() => {});
  }
  // Entries added while this ran (a save during sync) must survive the rewrite.
  const handled = new Set(queue.map((q) => q.id));
  const added = (await readQueue(userId)).filter((q) => !handled.has(q.id));
  await writeQueueRaw(userId, [...remaining, ...added]);
  return synced;
}
