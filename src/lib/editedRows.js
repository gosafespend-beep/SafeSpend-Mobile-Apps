/**
 * A saved change is shown in lists at once. The full refresh behind it takes
 * seconds on a slow connection, and an old amount after "Save" looks like the
 * change was lost.
 */
import { expenseRow, incomeRow, newestFirst } from './txnRows';

const listeners = new Set();
export const onRowEdited = (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const rowEdited = (row) => listeners.forEach((fn) => fn(row));

/** The listed row as it reads after `patch` was saved to the database. */
export function editedRow(txn, patch, { categories = [], currency } = {}) {
  const [prefix, id] = String(txn.id).split(/-(.+)/);
  const raw = { ...patch, id, created_at: txn.createdAt, is_recurring: txn.isRecurring };
  const opts = { categories, currencyOf: { [patch.account_id]: currency } };
  return { ...(prefix === 'e' ? expenseRow(raw, opts) : incomeRow(raw, opts)), time: txn.time };
}

/** Puts an edited row in its place; one moved out of the dates shown is dropped. */
export function withEdit(rows, row, start, end) {
  if (!rows || !rows.some((r) => r.id === row.id)) return rows;
  const rest = rows.filter((r) => r.id !== row.id);
  return row.date >= start && row.date < end ? [...rest, row].sort(newestFirst) : rest;
}
