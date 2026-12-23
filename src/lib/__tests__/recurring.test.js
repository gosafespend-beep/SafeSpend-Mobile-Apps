/** Entering repeating items when they come due, against a stand-in database. */
let mockDb;
jest.mock('../supabase', () => ({ supabase: { from: (t) => mockDb.from(t) } }));
jest.mock('../fx', () => ({ fetchRates: async () => null, convert: (a) => a, toUsd: () => null }));

import { processDueRecurring, nextDueFromToday, isBillCopy, isDebtCopy } from '../recurring';
import { assembleSafeToSpend } from '../safeToSpend';
import { toLocalISODate } from '../date';

const day = (offset) => { const d = new Date(); return toLocalISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset)); };

/** Just enough of the Supabase client: filters, updates that report what they changed, inserts. */
function fakeDb(rules) {
  const db = { tables: { recurring_transactions: rules.map((r) => ({ ...r })), incomes: [], expenses: [], accounts: [] }, failInserts: false, readOnly: false };
  db.from = (table) => {
    const filters = []; let patch = null;
    const run = async () => {
      await new Promise((r) => { setTimeout(r, 0); });
      if (patch && db.readOnly) return { data: [], error: null };
      const rows = db.tables[table].filter((r) => filters.every((f) => f(r)));
      if (patch) rows.forEach((r) => Object.assign(r, patch));
      return { data: rows.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
      lte: (k, v) => { filters.push((r) => r[k] <= v); return q; },
      update: (p) => { patch = p; return q; },
      insert: async (row) => {
        if (db.failInserts || db.readOnly) return { error: { message: 'refused' } };
        db.tables[table].push({ ...row });
        return { error: null };
      },
      then: (ok, bad) => run().then(ok, bad),
    };
    return q;
  };
  return db;
}

const pay = { id: 'pay', user_id: 'u', type: 'income', amount: 500, description: 'Restaurant', category: 'Salary', frequency: 'weekly', next_due: day(-9), account_id: 'bank', is_active: true };
const gym = { ...pay, id: 'gym', type: 'expense', amount: 40, description: 'Gym', category: 'Health', next_due: day(0) };

describe('entering what came due', () => {
  test('each one on its own date, and only once', async () => {
    mockDb = fakeDb([pay, gym]);
    expect(await processDueRecurring('u')).toBe(3);
    expect(mockDb.tables.incomes.map((i) => i.date)).toEqual([day(-9), day(-2)]);
    expect(mockDb.tables.expenses).toHaveLength(1);
    expect(mockDb.tables.recurring_transactions.map((r) => r.next_due)).toEqual([day(5), day(7)]);
    expect(await processDueRecurring('u')).toBe(0);
  });
  test('once when the phone and the web open together', async () => {
    mockDb = fakeDb([pay, gym]);
    const [a, b] = await Promise.all([processDueRecurring('u'), processDueRecurring('u')]);
    expect(a + b).toBe(3);
    expect(mockDb.tables.incomes).toHaveLength(2);
    expect(mockDb.tables.expenses).toHaveLength(1);
  });
  test('the repeating copy of a bill or a debt is left alone', async () => {
    mockDb = fakeDb([{ ...gym, description: 'Rent (Bill)' }, { ...gym, description: 'Visa - Minimum Payment' }]);
    expect(await processDueRecurring('u')).toBe(0);
    expect(mockDb.tables.expenses).toHaveLength(0);
    expect(mockDb.tables.recurring_transactions[0].next_due).toBe(day(0));
  });
  test('still due if it could not be entered, or the person is read-only', async () => {
    mockDb = fakeDb([pay]); mockDb.failInserts = true;
    expect(await processDueRecurring('u')).toBe(0);
    expect(mockDb.tables.recurring_transactions[0].next_due).toBe(day(-9));
    mockDb = fakeDb([pay]); mockDb.readOnly = true;
    expect(await processDueRecurring('u')).toBe(0);
    expect(mockDb.tables.incomes).toHaveLength(0);
    expect(mockDb.tables.recurring_transactions[0].next_due).toBe(day(-9));
  });
});

test('an item switched back on carries on from today', () => {
  expect(nextDueFromToday('2026-07-31', 'monthly', '2026-11-10')).toBe('2026-11-30');
  expect(nextDueFromToday('2026-11-10', 'monthly', '2026-11-10')).toBe('2026-11-10');
  expect(nextDueFromToday('2026-12-01', 'monthly', '2026-11-10')).toBe('2026-12-01');
});

test('only the names the web forms made count as copies', () => {
  expect(isBillCopy({ type: 'expense', description: 'Rent (Bill)' })).toBe(true);
  expect(isBillCopy({ type: 'income', description: 'Rent (Bill)' })).toBe(false);
  expect(isBillCopy({ type: 'expense', description: 'Bill' })).toBe(false);
  expect(isDebtCopy({ type: 'expense', description: 'Visa - Minimum Payment' })).toBe(true);
});

test('Safe to Spend counts a bill once when it also has a repeating copy', () => {
  const now = new Date(2026, 10, 10);
  const run = ({ bills = [], recurring = [] }) => {
    const parts = [[{ id: 'b', type: 'bank', initial_balance: 1000 }], [], [], [], bills, [], [], [], recurring, [], []];
    return assembleSafeToSpend(parts.map((data) => ({ data })), { now }).available.availableToSpend;
  };
  const copy = { type: 'expense', amount: 200, description: 'Rent (Bill)', next_due: '2026-11-25', frequency: 'monthly', is_active: true };
  expect(run({ bills: [{ id: 'x', name: 'Rent', amount: 200, due_day: 25 }], recurring: [copy] })).toBe(800);
  // A debt is not counted anywhere else, so its minimum payment still is.
  expect(run({ recurring: [{ ...copy, description: 'Loan - Minimum Payment' }] })).toBe(800);
});
