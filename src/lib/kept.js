import { useState, useCallback, useEffect, useRef } from 'react';
import { cacheGet, cacheSet } from './cache';
import { coachChat } from './coachChat';

/**
 * Last known values, so going back to a screen shows its numbers at once and
 * then freshens them. They are held in memory while the app is open, and the
 * latest of each kind is also written to the phone, so every screen still opens
 * with no connection.
 *
 * Keys are `person:kind:which one`. forgetAll() runs when someone signs out.
 */
const kept = new Map();
const MOST = 60;

const keep = (key, value) => {
  kept.delete(key);
  kept.set(key, value);
  if (kept.size > MOST) kept.delete(kept.keys().next().value);
};

// One slot on the phone per kind of screen, or every month ever looked at would
// pile up there. Writing waits a moment, out of the way of drawing the screen.
const slotOf = (key) => { const [uid, kind] = key.split(':'); return uid && uid !== 'undefined' ? { uid, slot: `kept-${kind}` } : null; };
const writes = new Map();
function save(key, value) {
  const at = slotOf(key);
  if (!at) return;
  const id = `${at.uid}:${at.slot}`;
  clearTimeout(writes.get(id));
  writes.set(id, setTimeout(() => { writes.delete(id); cacheSet(at.uid, at.slot, { key, value }); }, 1500));
}

/** useState that remembers. A key it has seen before starts from what it last held. */
export function useKept(key, first = null, { onPhone = true } = {}) {
  const [value, setValue] = useState(() => (kept.has(key) ? kept.get(key) : first));
  const now = useRef(key);
  now.current = key;
  // An answer that arrives after moving on is remembered, but not shown.
  // `onlyIfEmpty` is for older copies that must not replace a real answer.
  const set = useCallback((v, onlyIfEmpty = false) => {
    if (onlyIfEmpty && kept.has(key)) return;
    keep(key, v);
    if (onPhone && !onlyIfEmpty) save(key, v);
    if (now.current === key) setValue(v);
  }, [key, onPhone]);
  useEffect(() => {
    if (kept.has(key)) { setValue(kept.get(key)); return; }
    const at = onPhone && slotOf(key);
    if (at) cacheGet(at.uid, at.slot).then((was) => { if (was?.key === key) set(was.value, true); });
  }, [key, onPhone, set]);
  return [value, set];
}

/**
 * One load for everyone asking for the same thing. The accounts and categories
 * are wanted by a dozen forms at once, and each used to read the whole history
 * for itself. `tick` moves on after every change, which starts a new load; an
 * answer is also not trusted for long, as another device may have changed it.
 */
const shared = new Map();
const FRESH_MS = 30000;

export function sharedLoad(key, tick, load, clock = Date.now) {
  const had = shared.get(key);
  if (had && had.tick === tick && clock() - had.at < FRESH_MS) return had.promise;
  const entry = { tick, at: clock(), promise: load() };
  shared.set(key, entry);
  // A failure must be tried again by the next one who asks.
  entry.promise.catch(() => { if (shared.get(key) === entry) shared.delete(key); });
  return entry.promise;
}

export function forgetAll() { kept.clear(); shared.clear(); coachChat.clear(); }
