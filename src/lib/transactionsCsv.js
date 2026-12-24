import { csvCell } from './format';
import { categoryNamer } from './txnRows';

/**
 * Income and spending as CSV, newest first. Amounts are in their account's own
 * currency, so the currency is always beside them: 5,000 shillings and 5,000
 * dollars must not read the same.
 */
export function transactionsCsv({ expenses = [], incomes = [], accounts = [], categories = [], currency }) {
  const account = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const name = categoryNamer(categories);
  const row = (x, type, cat) => {
    const a = account[x.account_id];
    return [x.date, type, x.amount, a?.currency || currency || '', cat, x.note || '', a?.name || ''];
  };
  const rows = [
    ...expenses.map((e) => row(e, 'Expense', name(e.category))),
    ...incomes.map((i) => row(i, 'Income', i.source || name(i.category))),
  ].sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
  // The mark at the start tells Excel the file is UTF-8, or names with accents break.
  return `\uFEFF${[['Date', 'Type', 'Amount', 'Currency', 'Category', 'Note', 'Account'], ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
}
