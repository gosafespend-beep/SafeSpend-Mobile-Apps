/** 'annual' or 'monthly' from a plan name or a store product id, else null. */
export function planKind(id) {
  const s = String(id || '').toLowerCase();
  if (/annual|year/.test(s)) return 'annual';
  if (/month/.test(s)) return 'monthly';
  return null;
}

export const PLAN_NAME = { annual: 'Yearly', monthly: 'Monthly' };

/** Who takes the money: a store by name, or null for a plan bought on the web. */
export function storeFor(provider, here) {
  const p = String(provider || '').toLowerCase();
  if (!p || p === 'paystack') return null;
  if (p.includes('play')) return 'Google Play';
  if (p.includes('app_store')) return 'the App Store';
  return here;
}
