import { useSyncExternalStore } from 'react';

/**
 * Things the person has just deleted. They leave the lists on the tap, because
 * a row that stays for seconds on a slow connection looks like the delete did
 * not work. If the delete fails, the row comes back.
 */
let ids = new Set();
const listeners = new Set();
const change = (fn) => { const next = new Set(ids); fn(next); ids = next; listeners.forEach((l) => l()); };

export const hide = (id) => change((s) => s.add(id));
export const unhide = (id) => change((s) => s.delete(id));
export const goneIds = () => ids;
const subscribe = (l) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** The ids to leave out; a new Set each time it changes, so it works in useMemo. */
export const useGone = () => useSyncExternalStore(subscribe, goneIds, goneIds);

export const without = (rows, gone) => (gone.size && rows && rows.some((r) => gone.has(r.id)) ? rows.filter((r) => !gone.has(r.id)) : rows);
