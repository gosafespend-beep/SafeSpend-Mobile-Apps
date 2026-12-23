/**
 * One shape for a transaction wherever it is listed (Home, Activity, Search, an
 * account), so tapping it always opens with everything the detail and edit
 * screens need. `amount` is in the account's own currency.
 */
import { categoryLook } from './categoryLook';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Categories are stored by name; older web rows hold the category's id. */
export function categoryNamer(categories = []) {
  const byId = {};
  categories.forEach((k) => { byId[k.id] = k.name; });
  return (v) => (UUID_RE.test(v || '') && byId[v] ? byId[v] : v || 'Uncategorized');
}

export function timeOf(createdAt) {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function expenseRow(e, { categories = [], name = categoryNamer(categories), currencyOf = {} } = {}) {
  const cat = name(e.category);
  return {
    id: `e-${e.id}`, type: 'expense', label: e.note || cat, cat, note: e.note || '',
    amount: Number(e.amount || 0), date: e.date, time: timeOf(e.created_at), createdAt: e.created_at || '',
    currency: currencyOf[e.account_id] || null, accountId: e.account_id || null, isRecurring: !!e.is_recurring,
    ...categoryLook(cat, categories),
  };
}

export function incomeRow(i, { currencyOf = {} } = {}) {
  return {
    id: `i-${i.id}`, type: 'income', label: i.note || i.source || 'Income', cat: i.source || 'Income', note: i.note || '',
    amount: Number(i.amount || 0), date: i.date, time: timeOf(i.created_at), createdAt: i.created_at || '',
    currency: currencyOf[i.account_id] || null, accountId: i.account_id || null, isRecurring: !!i.is_recurring,
    icon: 'banknote', color: null,
  };
}

export const newestFirst = (a, b) => (a.date === b.date
  ? (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
  : a.date < b.date ? 1 : -1);
