/**
 * Debts that count toward net worth on top of the accounts.
 *
 * A card can be both a credit account and a tracked debt. Its balance is already
 * in the account, so counting the debt too would show the same money owed twice.
 */
export function countableDebts(debts = [], accounts = []) {
  const cards = new Set(accounts.filter((a) => String(a.type || '').toLowerCase() === 'credit').map((a) => a.id));
  return debts.filter((d) => d.is_active !== false && Number(d.current_balance || 0) > 0 && !cards.has(d.linked_credit_account_id));
}

/**
 * Net worth at the end of each month, worked backwards from today by taking off
 * everything that happened afterwards. `flows` are { date, net } in one currency.
 */
export function netWorthHistory(current, flows, monthKeys) {
  return monthKeys.map((k) => current - flows.reduce((s, f) => (String(f.date).slice(0, 7) > k ? s + f.net : s), 0));
}
