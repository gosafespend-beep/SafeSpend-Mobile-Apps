/**
 * The + button sits over the right edge, where the amounts are. It steps aside
 * while someone scrolls down to read and returns when they scroll back up.
 */
let hidden = false;
let lastY = 0;
const listeners = new Set();

const set = (next) => {
  if (hidden === next) return;
  hidden = next;
  listeners.forEach((l) => l());
};

export const fabHidden = { get: () => hidden, subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); } };
export const showFab = () => { lastY = 0; set(false); };

/** Pass to a scroll view's onScroll. */
export function onFabScroll(e) {
  const y = e.nativeEvent.contentOffset.y;
  if (y <= 8) { lastY = y; set(false); return; }
  if (Math.abs(y - lastY) < 12) return;
  set(y > lastY);
  lastY = y;
}
