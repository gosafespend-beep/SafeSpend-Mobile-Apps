/**
 * Which rows a list should be showing, given what it showed a moment ago.
 *
 * A row that has gone stays in its old place, marked `leaving`, until it has
 * folded away. A row that is new is marked `fresh` so it can slide in. Calling
 * it again with the same rows changes nothing.
 *
 * before: [{ key, leaving?, fresh? }], now: [{ key, ... }]
 */
export function mergeRows(before, now) {
  const next = new Map(now.map((r) => [r.key, r]));
  const old = new Map(before.map((r) => [r.key, r]));
  const out = now.map((r) => {
    const was = old.get(r.key);
    return { ...r, fresh: was && !was.leaving ? !!was.fresh : true, leaving: false };
  });
  before.forEach((r, i) => {
    if (next.has(r.key)) return;
    // Straight after whatever came before it, or first.
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((x) => x.key === before[j].key);
      if (k >= 0) { at = k + 1; break; }
    }
    out.splice(at, 0, { ...r, leaving: true });
  });
  return out;
}
