import { round2 } from './amount';

/**
 * Where a scanned amount goes when the receipt names its own currency.
 *
 * An entry is in the currency of its account, so 705 shillings put against a
 * pound account used to be recorded as £705. In order: the account already
 * shown, if its currency matches; another account in that currency, unless the
 * person chose this one themselves; otherwise the amount converted at today's
 * rate. With no rate the amount is left for them to type.
 *
 * kind: 'same' | 'switched' | 'converted' | 'norate'
 */
export function receiptMoney({ amount, currency, accounts = [], accountId = null, picked = false, base, convert, hasRate }) {
  const value = Number(amount) || 0;
  const inUse = accounts.find((a) => a.id === accountId)?.currency || base;
  if (!currency || currency === inUse) return { kind: 'same', amount: value, accountId, into: inUse };
  const other = picked ? null : accounts.find((a) => a.currency === currency);
  if (other) return { kind: 'switched', amount: value, accountId: other.id, into: currency, account: other.name };
  if (hasRate(currency) && hasRate(inUse)) return { kind: 'converted', amount: round2(convert(value, currency, inUse)), accountId, into: inUse };
  return { kind: 'norate', amount: null, accountId, into: inUse };
}

/** What the form says about it. `show(amount, currency)` formats money. */
export function receiptNote(result, { amount, currency }, show) {
  const check = 'Check it before saving.';
  if (result.kind === 'switched') return `This receipt is in ${currency}, so it goes to ${result.account}. ${check}`;
  if (result.kind === 'converted') return `The receipt says ${show(amount, currency)}, about ${show(result.amount, result.into)} at today’s rate. ${check}`;
  if (result.kind === 'norate') return `The receipt says ${show(amount, currency)}. We have no rate for ${currency}, so type what it cost in ${result.into}.`;
  return `Filled in from your receipt. ${check}`;
}
