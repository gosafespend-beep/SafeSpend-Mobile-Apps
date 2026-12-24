/** The money and date rules behind the December 2026 UI overhaul. */
jest.mock('@react-native-async-storage/async-storage', () => {
  let store = {};
  return { __esModule: true, default: {
    getItem: async (k) => (k in store ? store[k] : null),
    setItem: async (k, v) => { store[k] = v; },
    removeItem: async (k) => { delete store[k]; },
    __reset: () => { store = {}; },
  } };
});
jest.mock('../supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-notifications', () => ({ SchedulableTriggerInputTypes: {}, setNotificationHandler: () => {} }), { virtual: true });
jest.mock('expo-device', () => ({ isDevice: true }), { virtual: true });
jest.mock('react-native', () => ({ Platform: { OS: 'android', select: (o) => o.android } }), { virtual: true });

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';
import { parseAmount, parseRate, amountToInput, nextTypedAmount, round2 } from '../amount';
import { formatDate, setDateFormat, setWeekStart, weekdayLabels, leadingBlanks, addMonthsISO, daysUntil, parseLocalDate, toLocalISODate } from '../date';
import { billAppliesTo, dueDayIn, firstDueDate, splitByDone } from '../billSchedule';
import { computeAvailableToSpend, occurrencesLeftThisMonth } from '../available';
import { assembleSafeToSpend, everydayPace } from '../safeToSpend';
import { categoryBaselines, sameSpanLastMonth, monthsInRange } from '../trends';
import { payoff, durationLabel } from '../payoff';
import { buildSeed, previewInputs, saveSeed, nextPayDate, COLUMNS, categoryForFirstExpense } from '../onboardingSeed';
import { DEFAULT_CATEGORIES } from '../categoryLook';
import { findSubscriptions } from '../subscriptions';
import { countableDebts, netWorthHistory } from '../netWorth';
import { computeHealthScore, healthInputs } from '../healthScore';
import { allRows, isNetworkError, queryAll, mustSucceed } from '../query';
import { enqueueInsert, flushQueue, pendingCount, rejectedEntries, retryRejected } from '../writeQueue';
import { billReminderPlan } from '../notifications';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);

describe('reading typed amounts', () => {
  test.each([
    ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1234,56', 1234.56], ['12,5', 12.5], ['1,234', 1234], ['1.234', 1234],
    ['KSh 27,000', 27000], ['Rs. 500', 500], ['0.125', 0.125], ['1,00,000', 100000], ['٢٥٠', 250], ['', 0], ['abc', 0],
  ])('%s is %d', (text, n) => expect(parseAmount(text)).toBeCloseTo(n, 6));
  test('a minus sign only counts where it is allowed', () => {
    expect(parseAmount('-50')).toBe(50);
    expect(parseAmount('-50', { allowNegative: true })).toBe(-50);
  });
  test('rates keep three decimals', () => expect(parseRate('3.125')).toBe(3.125));
  test('stored amounts come back as they were typed', () => {
    expect(amountToInput(1200)).toBe('1200');
    expect(amountToInput(12.5)).toBe('12.50');
    expect(amountToInput(null)).toBe('');
    expect(round2(1.005)).toBe(1.01);
  });
  test('typing accepts a comma decimal and refuses a third decimal', () => {
    expect(nextTypedAmount('12,')).toBe('12.');
    expect(nextTypedAmount('1,234')).toBe('1234');
    expect(nextTypedAmount('1.234')).toBeNull();
  });
});

describe('dates', () => {
  afterEach(() => { setDateFormat('MM/DD/YYYY'); setWeekStart('sunday'); });
  test('a stored date is the same calendar day in any time zone', () => {
    expect(toLocalISODate(parseLocalDate('2026-03-01'))).toBe('2026-03-01');
    expect(formatDate('2026-03-01')).toBe('Mar 1');
  });
  test('the date setting changes every style', () => {
    setDateFormat('DD/MM/YYYY');
    expect(formatDate('2026-12-31', 'numeric')).toBe('31/12/2026');
    expect(formatDate('2026-12-31')).toBe('31 Dec');
    setDateFormat('YYYY-MM-DD');
    expect(formatDate('2026-12-31', 'numeric')).toBe('2026-12-31');
  });
  test('the week-start setting moves the calendar', () => {
    expect(weekdayLabels(3)[0]).toBe('Sun');
    expect(leadingBlanks(2026, 10)).toBe(0); // 1 Nov 2026 is a Sunday
    setWeekStart('monday');
    expect(weekdayLabels(3)[0]).toBe('Mon');
    expect(leadingBlanks(2026, 10)).toBe(6);
  });
  test('adding months stops at the end of a short month', () => expect(addMonthsISO(6, at(2026, 8, 31))).toBe('2027-02-28'));
  test('days until counts calendar days, not hours', () => {
    expect(daysUntil('2026-11-02', at(2026, 11, 1, 23))).toBe(1);
    expect(daysUntil('2026-03-09', at(2026, 3, 7))).toBe(2); // across a clock change in the US
  });
});

describe('when a bill is due', () => {
  test('the 31st falls on the last day of short months', () => {
    expect(dueDayIn({ due_day: 31 }, 2026, 1)).toBe(28);
    expect(dueDayIn({ due_day: 31 }, 2026, 0)).toBe(31);
  });
  test('a bill added after its day this month is not overdue', () => {
    const bill = { due_day: 5, created_at: at(2026, 11, 20).toISOString() };
    expect(billAppliesTo(bill, 2026, 10)).toBe(false);
    expect(billAppliesTo(bill, 2026, 11)).toBe(true);
    expect(firstDueDate(5, at(2026, 11, 20))).toBe('2026-12-05');
  });
});

describe('Safe to Spend', () => {
  const now = at(2026, 11, 10);
  test('the listed parts always add up to the number', () => {
    const r = computeAvailableToSpend({
      liquidBalance: 2000, now,
      bills: [{ id: 'a', name: 'Rent', amount: 800, due_day: 28 }, { id: 'b', name: 'Paid', amount: 100, due_day: 2 }],
      billStatuses: [{ bill_id: 'b', is_paid: true }],
      cards: [{ name: 'Visa', amount: 150 }],
      goals: [{ name: 'Trip', target_amount: 1200, current_amount: 0, reserved: 50, deadline: '2027-02-10' }],
      recurring: [{ type: 'income', amount: 500, frequency: 'weekly', next_due: '2026-11-13' }],
    });
    expect(r.lines.reduce((s, l) => s + l.sign * l.amount, 0)).toBeCloseTo(r.availableToSpend, 2);
    expect(r.unpaidBillsThisMonth).toBe(800);
    expect(r.expectedIncomeThisMonth).toBe(1500); // 13th, 20th, 27th
    expect(r.cardOwed).toBe(150);
    expect(r.goalsReserved).toBe(50);
    expect(r.goalContributions).toBe(400);
  });
  test('money added to a goal this month is not asked for twice', () => {
    const base = { name: 'Trip', target_amount: 900, deadline: '2027-02-10' };
    const before = computeAvailableToSpend({ liquidBalance: 1000, now, goals: [{ ...base, current_amount: 0 }] });
    const after = computeAvailableToSpend({ liquidBalance: 1000, now, goals: [{ ...base, current_amount: 300, reserved: 300, contributed_this_month: 300 }] });
    expect(before.availableToSpend).toBe(700);
    expect(after.availableToSpend).toBe(700);
  });
  test('something due today is already in the balance', () => {
    expect(occurrencesLeftThisMonth({ next_due: '2026-11-10', frequency: 'weekly' }, now)).toEqual(['2026-11-17', '2026-11-24']);
  });
  test('owing more than there is says so', () => {
    const r = computeAvailableToSpend({ liquidBalance: 100, now, bills: [{ id: 'a', amount: 300, due_day: 20 }] });
    expect(r.availableToSpend).toBe(-200);
    expect(r.status).toBe('danger');
    expect(r.dailySafe).toBe(0);
  });
  const run = (over = {}) => {
    const d = { accounts: [], expenses: [], incomes: [], transfers: [], bills: [], statuses: [], goals: [], contributions: [], recurring: [], debts: [], trail: [], ...over };
    return assembleSafeToSpend(Object.values(d).map((data) => ({ data })), { now, currency: 'USD', convert: (a, from, to) => (from === 'KES' && to === 'USD' ? a / 100 : a) });
  };
  test('card spending lowers it; a card tracked as a debt counts its minimum', () => {
    const accounts = [{ id: 'b', name: 'Bank', type: 'bank', initial_balance: 1000 }, { id: 'c', name: 'Visa', type: 'credit', initial_balance: 400 }];
    expect(run({ accounts }).available.availableToSpend).toBe(600);
    expect(run({ accounts, debts: [{ linked_credit_account_id: 'c', minimum_payment: 25 }] }).available.availableToSpend).toBe(975);
  });
  test('savings are not spendable, and a goal kept there is not held back twice', () => {
    const accounts = [{ id: 'b', type: 'bank', initial_balance: 1000 }, { id: 's', type: 'savings', initial_balance: 5000 }];
    const goal = { id: 'g', name: 'Trip', target_amount: 900, current_amount: 300, initial_amount: 0 };
    expect(run({ accounts }).available.availableToSpend).toBe(1000);
    expect(run({ accounts, goals: [goal] }).available.availableToSpend).toBe(700);
    expect(run({ accounts, goals: [{ ...goal, linked_account_id: 's' }] }).available.availableToSpend).toBe(1000);
  });
  test('each row converts from its own currency', () => {
    const r = run({ accounts: [{ id: 'b', type: 'bank', initial_balance: 100000, currency: 'KES' }], bills: [{ id: 'x', name: 'Rent', amount: 20000, currency: 'KES', due_day: 25 }] });
    expect(r.available.availableToSpend).toBe(800);
  });
  test('pace needs two weeks of entries and leaves out bills', () => {
    const e = (date, amount, category = 'Food') => ({ date, amount, category });
    expect(everydayPace([e('2026-11-09', 50)], (x) => x.amount, now)).toBe(0);
    const rows = [e('2026-10-22', 100), e('2026-11-01', 100), e('2026-11-02', 900, 'Bills')];
    expect(everydayPace(rows, (x) => x.amount, now)).toBe(10); // 200 over 20 days
  });
});

describe('comparisons use whole months', () => {
  const now = at(2026, 11, 10);
  test('a category baseline needs both months', () => {
    const rows = [{ date: '2026-09-03', category: 'Food', amount: 100 }, { date: '2026-10-03', category: 'Food', amount: 300 }, { date: '2026-10-04', category: 'Gift', amount: 80 }, { date: '2026-11-04', category: 'Food', amount: 999 }];
    expect(categoryBaselines(rows, { now })).toEqual({ Food: 200 });
  });
  test('last month is compared up to the same day', () => {
    expect(sameSpanLastMonth([{ date: '2026-10-10', amount: 5 }, { date: '2026-10-11', amount: 7 }], now)).toBe(5);
    expect(sameSpanLastMonth([{ date: '2026-02-28', amount: 5 }, { date: '2026-03-01', amount: 7 }], at(2026, 3, 31))).toBe(5);
  });
  test('averages do not divide by months that have not happened', () => {
    expect(monthsInRange('2026-01-01', '2027-01-01', { now })).toBe(11);
    expect(monthsInRange('2026-01-01', '2027-01-01', { now, firstActivity: '2026-10-05' })).toBe(2);
  });
});

describe('paying off a debt', () => {
  test('interest is added every month', () => {
    const r = payoff(1000, 12, 100);
    expect(r.months).toBe(11);
    expect(r.interest).toBeGreaterThan(55);
    expect(r.interest).toBeLessThan(62);
  });
  test('a payment below the interest never clears it', () => expect(payoff(1000, 24, 20)).toEqual({ never: true }));
  test('without a payment there is nothing to say', () => expect(payoff(1000, 12, 0)).toBeNull());
  test('lengths read as words', () => { expect(durationLabel(40)).toBe('3 years 4 months'); expect(durationLabel(1)).toBe('1 month'); });
});

describe('saving setup', () => {
  const now = at(2026, 11, 10);
  const answers = { accountType: 'bank', balance: 500, payAmount: 2000, payFrequency: 'monthly', payDate: '2026-11-25', billName: 'Rent', billAmount: 700, billDay: 28, firstAmount: 4, firstWhat: 'Coffee' };
  const seed = buildSeed({ userId: 'u', currency: 'KES', answers, now });
  test('writes only columns that exist', () => {
    const rows = { accounts: seed.account, recurring_transactions: { ...seed.income, account_id: 'a' }, bills: seed.bill, expenses: { ...seed.expense, account_id: 'a' }, categories: { user_id: 'u', ...DEFAULT_CATEGORIES[0] } };
    Object.entries(rows).forEach(([table, row]) => Object.keys(row).forEach((k) => expect(COLUMNS[table]).toContain(k)));
  });
  test('the balance they typed is the balance they see', () => {
    expect(seed.account.initial_balance - seed.expense.amount).toBe(500);
    expect(previewInputs(seed, now).liquidBalance).toBe(500);
    expect(seed.bill.currency).toBe('KES');
  });
  test('the preview matches the real calculation', () => {
    expect(computeAvailableToSpend({ ...previewInputs(seed, now), now }).availableToSpend).toBe(500 + 2000 - 700);
  });
  test('every quick answer has a standard category', () => {
    const names = DEFAULT_CATEGORIES.map((x) => x.name);
    ['Coffee', 'Lunch', 'Groceries', 'Transport', 'Snack', 'Something else'].forEach((w) => expect(names).toContain(categoryForFirstExpense(w)));
  });
  test('pay due today is not counted again', () => expect(nextPayDate('2026-11-10', 'monthly', now)).toBe('2026-12-10'));
  test('trying again never saves the same thing twice', async () => {
    const inserted = []; let failBills = true;
    const client = { from: (t) => ({ insert: (row) => ({ select: () => ({ single: async () => {
      if (t === 'bills' && failBills) return { data: null, error: { message: 'x' } };
      inserted.push([t, row]); return { data: { id: `${t}1` }, error: null };
    } }) }) }) };
    const progress = {};
    expect((await saveSeed(client, seed, progress)).ok).toBe(false);
    failBills = false;
    expect(await saveSeed(client, seed, progress)).toEqual({ ok: true, error: null, expenseSaved: true });
    expect(inserted.map((x) => x[0])).toEqual(['accounts', 'recurring_transactions', 'bills', 'expenses']);
    expect(inserted[3][1].account_id).toBe('accounts1');
  });
});

describe('finding subscriptions', () => {
  const e = (date, amount, over = {}) => ({ date, amount, native: amount, currency: 'USD', label: 'Netflix', category: 'Fun', ...over });
  const months = [e('2026-08-05', 10), e('2026-09-05', 10), e('2026-10-05', 11.5), e('2026-11-05', 11.5)];
  test('same payee, about monthly, about the same amount', () => {
    const [s] = findSubscriptions(months, [], new Date(2026, 10, 20));
    expect(s).toMatchObject({ name: 'Netflix', count: 4, lastDate: '2026-11-05' });
    expect(s.priceHike.pct).toBe(15);
  });
  test('leaves out tracked ones, weekly shops and rows with no payee', () => {
    expect(findSubscriptions(months, ['Netflix'])).toEqual([]);
    expect(findSubscriptions([e('2026-11-01', 10), e('2026-11-08', 10)])).toEqual([]);
    expect(findSubscriptions(months.map((x) => ({ ...x, label: 'Fun' })))).toEqual([]);
  });
});

describe('net worth and health', () => {
  test('a card tracked as a debt is owed once', () => {
    const debts = [{ current_balance: 100, linked_credit_account_id: 'c' }, { current_balance: 50 }, { current_balance: 0 }];
    expect(countableDebts(debts, [{ id: 'c', type: 'credit' }])).toHaveLength(1);
  });
  test('history works back from today', () => {
    expect(netWorthHistory(1000, [{ date: '2026-11-02', net: 200 }, { date: '2026-10-02', net: -50 }], ['2026-09', '2026-10', '2026-11'])).toEqual([850, 800, 1000]);
  });
  test('a brand new account has no score', () => {
    const r = computeHealthScore(healthInputs({}));
    expect(r.score ?? null).toBeNull();
  });
  test('the score uses whole months', () => {
    const h = healthInputs({ completeMonths: [{ income: 1000, expense: 800 }, { income: 1000, expense: 600 }], totalDebt: 1200, liquidAssets: 10 });
    expect(h).toMatchObject({ savingsRate: 30, avgMonthlyExpense: 700, debtToIncome: 0.1, spendTrendPct: -25 });
  });
});

describe('reading and writing with a bad connection', () => {
  beforeEach(() => { AsyncStorage.__reset(); supabase.from.mockReset(); });
  test('a failed read throws instead of looking empty', async () => {
    await expect(queryAll([Promise.resolve({ data: null, error: { message: 'Network request failed' } })])).rejects.toThrow();
    await expect(mustSucceed(Promise.resolve({ error: { message: 'no', code: '42501' } }))).rejects.toMatchObject({ code: '42501' });
  });
  test('knows a lost connection from a refusal', () => {
    expect(isNetworkError({ message: 'TypeError: Network request failed' })).toBe(true);
    expect(isNetworkError({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' })).toBe(true);
    expect(isNetworkError({ message: 'permission denied for table bills' })).toBe(false);
  });
  test('reads past the first thousand rows', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ id: i }));
    const make = () => ({ order: () => ({ range: async (a, b) => ({ data: all.slice(a, b + 1), error: null }) }) });
    expect((await allRows(make)).data).toHaveLength(2300);
  });
  test('offline entries wait; refused ones are kept to look at, not lost', async () => {
    await enqueueInsert('u', 'expenses', { amount: 1 });
    await enqueueInsert('u', 'expenses', { amount: 2 });
    supabase.from.mockReturnValue({ insert: async () => ({ error: { message: 'Network request failed' } }) });
    expect(await flushQueue('u')).toBe(0);
    expect(await pendingCount('u')).toBe(2);
    supabase.from.mockReturnValue({ insert: async ([r]) => ({ error: r.amount === 1 ? { message: 'limit reached' } : null }) });
    expect(await flushQueue('u')).toBe(1);
    expect(await pendingCount('u')).toBe(0);
    expect(await rejectedEntries('u')).toMatchObject([{ reason: 'limit reached', rows: [{ amount: 1 }] }]);
    supabase.from.mockReturnValue({ insert: async () => ({ error: null }) });
    expect(await retryRejected('u')).toBe(1);
    expect(await rejectedEntries('u')).toEqual([]);
  });
  test('an entry saved while syncing is not lost', async () => {
    await enqueueInsert('u', 'expenses', { amount: 1 });
    supabase.from.mockReturnValue({ insert: async () => { await enqueueInsert('u', 'expenses', { amount: 9 }); return { error: null }; } });
    await flushQueue('u');
    expect(await pendingCount('u')).toBe(1);
  });
});

describe('bill reminders', () => {
  test('9am the day before, this month and next, not once paid', () => {
    const now = at(2026, 11, 10);
    const bills = [{ id: 'r', name: 'Rent', due_day: 28 }, { id: 'p', name: 'Phone', due_day: 5 }, { id: 'x', name: 'Off', due_day: 28, is_active: false }];
    const plan = billReminderPlan(bills, new Set(['r:2026:10']), now);
    expect(plan.map((p) => `${p.name} ${toLocalISODate(p.at)} ${p.at.getHours()}`)).toEqual(['Rent 2026-12-27 9', 'Phone 2026-12-04 9']);
  });
});

describe('Upcoming: what still needs someone comes first', () => {
  const items = [
    { key: 'a', date: '2026-12-01', state: 'recorded' },
    { key: 'b', date: '2026-12-15', state: 'recorded' },
    { key: 'c', date: '2026-12-15', state: 'overdue' },
    { key: 'd', date: '2026-12-23', state: 'paid' },
    { key: 'e', date: '2026-12-28', state: 'due' },
  ];
  const keys = (groups) => groups.map(([date, list]) => `${date.slice(8)}:${list.map((i) => i.key).join('')}`);
  test('late and coming days, then settled ones', () => {
    const { days, behind } = splitByDone(items, '2026-12-23');
    expect(keys(days)).toEqual(['15:c', '23:d', '28:e']);
    expect(keys(behind)).toEqual(['01:a', '15:b']);
  });
  test('one chosen day stays whole', () => {
    expect(keys(splitByDone(items.slice(1, 3), null).days)).toEqual(['15:bc']);
  });
});
