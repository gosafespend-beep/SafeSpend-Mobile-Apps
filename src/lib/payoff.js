/**
 * How long a debt takes to clear, with interest.
 *
 * Dividing the balance by the payment ignores interest: 10,000 at 24% paid at
 * 250 a month is about 6 years 9 months, not 3 years 4 months. And a payment
 * smaller than the monthly interest never clears it, which has to be said.
 *
 * Returns { months, interest } or { never: true } or null without a payment.
 */
export function payoff(balance, aprPercent, payment) {
  const owed = Number(balance) || 0;
  const pay = Number(payment) || 0;
  if (owed <= 0) return { months: 0, interest: 0 };
  if (pay <= 0) return null;
  const rate = Math.max(0, Number(aprPercent) || 0) / 100 / 12;
  if (rate > 0 && pay <= owed * rate) return { never: true };
  let left = owed;
  let months = 0;
  let interest = 0;
  while (left > 0.005 && months < 1200) {
    const i = left * rate;
    interest += i;
    left = left + i - pay;
    months += 1;
  }
  return left > 0.005 ? { never: true } : { months, interest: Math.round(interest * 100) / 100 };
}

/** A share as a whole percent, rounded down so 99.6% is never called finished.
 *  The small push undoes converting money: 3,000 of 30,000 is 10%, not 9.9999. */
export const wholePct = (pct) => Math.floor((pct || 0) + 1e-6);

/** "8 months", "2 years", "3 years 4 months". */
export function durationLabel(months) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n, w) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ') || 'under a month';
}
