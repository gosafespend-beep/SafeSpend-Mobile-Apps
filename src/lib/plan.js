/**
 * Whether someone has paid, when the server cannot be asked.
 *
 * The last confirmed answer is kept on the phone. Without it, opening the app
 * with no connection made every paying person look like they had never paid.
 */
const DAY = 86400000;
// A plan renews by itself, and that news needs a connection to reach us.
const GRACE_DAYS = 3;
// An answer with no end date is trusted for this long before it must be checked.
const MAX_AGE_DAYS = 30;

/** The kept answer if it can still be relied on, else null. `kept` is { plan, at }. */
export function usablePlan(kept, now = Date.now()) {
  const plan = kept?.plan;
  if (!plan || typeof kept.at !== 'number') return null;
  if (!plan.is_premium) return plan;
  const end = plan.period_end ? Date.parse(plan.period_end) : NaN;
  const until = Number.isNaN(end) ? kept.at + MAX_AGE_DAYS * DAY : end + GRACE_DAYS * DAY;
  return now < until ? plan : null;
}
