/**
 * The short trip an amount makes from the Add form into Safe to Spend.
 *
 * Home marks where the number is; the tabs screen draws the moving chip; the
 * number itself waits until the chip lands before it starts to roll, so cause
 * comes before effect. Saving never waits for any of this.
 */
export const LIFT = 240; // the form is still sliding away
export const TRAVEL = 460;

let target = null;
let landsAt = 0;
const listeners = new Set();

export const setFlightTarget = (node) => { target = node; };
export const onFlight = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Milliseconds until the chip lands, or 0 when nothing is on its way. */
export const untilLanding = (now = Date.now()) => Math.max(0, landsAt - now);

/**
 * Only an entry that changes the number on screen may fly: made today or
 * before, in an account, with the form closing behind it.
 */
export const shouldFly = ({ accountId, date, today, another }) => !!accountId && !another && date <= today;

/** Is the number itself visible, clear of the header and the tab bar? */
export const inView = ({ y, height }, windowHeight) => height > 0 && y > 60 && y + height < windowHeight - 120;

export function fly(entry, windowHeight) {
  if (!target?.measureInWindow || !listeners.size) return;
  landsAt = Date.now() + LIFT + TRAVEL;
  target.measureInWindow((x, y, width, height) => {
    if (!inView({ y, height }, windowHeight)) { landsAt = 0; return; }
    listeners.forEach((fn) => fn({ ...entry, to: { x: x + width / 2, y: y + height / 2 } }));
  });
}
