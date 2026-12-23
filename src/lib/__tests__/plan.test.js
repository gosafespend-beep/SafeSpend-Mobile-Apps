import { usablePlan } from '../plan';

const now = Date.parse('2026-12-23T12:00:00Z');
const at = now - 86400000;

describe('usablePlan', () => {
  it('trusts a paid plan until a little after it ends', () => {
    const plan = { is_premium: true, period_end: '2026-12-22T12:00:00Z' };
    expect(usablePlan({ plan, at }, now)).toBe(plan);
    expect(usablePlan({ plan, at }, now + 3 * 86400000)).toBeNull();
  });
  it('trusts a plan with no end date for a month', () => {
    const plan = { is_premium: true, period_end: null };
    expect(usablePlan({ plan, at }, now)).toBe(plan);
    expect(usablePlan({ plan, at }, now + 30 * 86400000)).toBeNull();
  });
  it('remembers that someone has no plan', () => {
    expect(usablePlan({ plan: { is_premium: false }, at }, now)).toEqual({ is_premium: false });
  });
  it('knows nothing when nothing was kept', () => {
    [null, undefined, {}, { plan: { is_premium: true } }].forEach((k) => expect(usablePlan(k, now)).toBeNull());
  });
});
