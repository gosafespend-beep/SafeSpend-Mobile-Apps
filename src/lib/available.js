/**
 * Safe to Spend: what can go out today without touching money that is already
 * spoken for.
 *
 *   money in spending accounts
 * + pay still to arrive this month
 * - bills still to pay this month
 * - repeating payments still to come this month
 * - what is owed on credit cards
 * - money already put toward goals that still sits in a spending account
 * - what goals with a deadline still need this month
 *
 * `lines` lists those parts in order, so the "How this is worked out" screen
 * always adds up to the number it explains.
 *
 * Every amount must already be in the display currency (see lib/safeToSpend.js).
 */
import { toLocalISODate, parseLocalDate } from './date';
import { billAppliesTo, dueDayIn } from './billSchedule';
import { advanceDate } from './recurring';

/** Dates after today, up to `end` (month end by default), on which a repeating
 *  item will happen. */
export function occurrencesLeftThisMonth(rule, now = new Date(), end = toLocalISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0))) {
  const today = toLocalISODate(now);
  const out = [];
  let next = String(rule.next_due || '').slice(0, 10);
  // Anything due today or earlier is posted by processDueRecurring when the app
  // opens, so it is already in the balance.
  for (let guard = 0; next && next <= end && guard < 800; guard++) {
    if (next > today) out.push(next);
    next = advanceDate(next, rule.frequency);
  }
  return out;
}

const sum = (list) => list.reduce((s, x) => s + x.amount, 0);
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const round = (n) => Math.round(n * 100) / 100;

export function computeAvailableToSpend({
  liquidBalance = 0,
  bills = [],
  billStatuses = [],
  goals = [],
  recurring = [],
  cards = [], // [{ name, amount, note }] owed on credit, already netted for debts
  avgDailySpend = 0,
  hasAccounts = true,
  now = new Date(),
}) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const daysRemaining = Math.max(1, totalDays - now.getDate() + 1); // includes today

  // Bills with an instalment this month that has not been marked paid.
  const paid = new Set(billStatuses.filter((s) => s.is_paid).map((s) => s.bill_id));
  const unpaidBillsList = bills
    .filter((b) => b.is_active !== false && !paid.has(b.id) && billAppliesTo(b, year, month))
    .map((b) => ({ name: b.name, amount: Number(b.amount || 0), date: toLocalISODate(new Date(year, month, dueDayIn(b, year, month))) }))
    .sort(byDate);

  // Repeating income and payments, every remaining occurrence (weekly pay lands
  // more than once).
  const expectedIncomeList = [];
  const upcomingExpenseList = [];
  recurring.filter((r) => r.is_active !== false && r.next_due).forEach((r) => {
    const amount = Number(r.amount || 0);
    const target = r.type === 'income' ? expectedIncomeList : upcomingExpenseList;
    occurrencesLeftThisMonth(r, now).forEach((d) => {
      target.push({ name: r.description || r.category || (r.type === 'income' ? 'Income' : 'Payment'), amount, date: d });
    });
  });
  expectedIncomeList.sort(byDate);
  upcomingExpenseList.sort(byDate);

  // Goals. `reserved` is money added through the app that never left a spending
  // account; `contributed_this_month` stops this month's target being asked for
  // twice once it has been put aside.
  const goalsReservedList = [];
  const goalNeedList = [];
  goals.forEach((g) => {
    const target = Number(g.target_amount || 0);
    const current = Number(g.current_amount || 0);
    const reserved = Math.max(0, Number(g.reserved || 0));
    if (reserved > 0) goalsReservedList.push({ name: g.name || 'Goal', amount: reserved });
    const deadline = parseLocalDate(g.deadline);
    if (!deadline || current >= target) return;
    const months = Math.max(1, (deadline.getFullYear() - year) * 12 + (deadline.getMonth() - month));
    const addedThisMonth = Math.max(0, Number(g.contributed_this_month || 0));
    const need = (target - current + addedThisMonth) / months - addedThisMonth;
    if (need > 0) goalNeedList.push({ name: g.name || 'Goal', amount: Math.min(need, target - current) });
  });

  const cardList = cards.filter((x) => x.amount > 0);

  const expectedIncomeThisMonth = sum(expectedIncomeList);
  const unpaidBillsThisMonth = sum(unpaidBillsList);
  const upcomingExpensesThisMonth = sum(upcomingExpenseList);
  const cardOwed = sum(cardList);
  const goalsReserved = sum(goalsReservedList);
  const goalContributions = sum(goalNeedList);
  const committed = unpaidBillsThisMonth + upcomingExpensesThisMonth + cardOwed + goalsReserved + goalContributions;
  const availableToSpend = liquidBalance + expectedIncomeThisMonth - committed;

  // Pace: does the person's own everyday spending fit in what is left?
  const dailySafe = availableToSpend > 0 ? availableToSpend / daysRemaining : 0;
  const projectedVariableSpend = Math.max(0, avgDailySpend) * daysRemaining;
  const projectedLeftover = availableToSpend - projectedVariableSpend;
  const onPaceToOverspend = avgDailySpend > 0 && projectedLeftover < 0 && availableToSpend >= 0;

  // Status. The low-room test is a share of the money coming in, not a fixed
  // 100, which meant nothing in shillings or rupees.
  const effective = liquidBalance + expectedIncomeThisMonth;
  const share = effective > 0 ? availableToSpend / effective : 0;
  let status; let statusMessage;
  if (!hasAccounts || (effective === 0 && committed === 0)) {
    status = 'new';
    statusMessage = hasAccounts ? 'Add your balance or log some income to see your number' : 'Add an account to see your number';
  } else if (availableToSpend < 0) {
    status = 'danger';
    statusMessage = 'What you owe this month is more than you have';
  } else if (onPaceToOverspend) {
    status = 'caution';
    statusMessage = 'At your usual pace you’ll run short this month';
  } else if (share < 0.2) {
    status = 'caution';
    statusMessage = 'Most of your money is already spoken for';
  } else {
    status = 'safe';
    statusMessage = expectedIncomeThisMonth > 0 ? 'Comfortable, counting pay still to come' : 'Comfortable for the rest of the month';
  }

  const lines = [
    { key: 'liquid', label: 'In your spending accounts', amount: round(liquidBalance), sign: 1, items: [] },
    { key: 'income', label: 'Pay still to arrive this month', amount: round(expectedIncomeThisMonth), sign: 1, items: expectedIncomeList },
    { key: 'bills', label: 'Bills still to pay', amount: round(unpaidBillsThisMonth), sign: -1, items: unpaidBillsList },
    { key: 'recurring', label: 'Repeating payments to come', amount: round(upcomingExpensesThisMonth), sign: -1, items: upcomingExpenseList },
    { key: 'cards', label: 'Owed on cards', amount: round(cardOwed), sign: -1, items: cardList },
    { key: 'reserved', label: 'Already set aside for goals', amount: round(goalsReserved), sign: -1, items: goalsReservedList },
    { key: 'goals', label: 'Goals need this month', amount: round(goalContributions), sign: -1, items: goalNeedList },
  ];

  return {
    availableToSpend: round(availableToSpend),
    liquidBalance: round(liquidBalance),
    unpaidBillsThisMonth: round(unpaidBillsThisMonth),
    expectedIncomeThisMonth: round(expectedIncomeThisMonth),
    upcomingExpensesThisMonth: round(upcomingExpensesThisMonth),
    cardOwed: round(cardOwed),
    goalsReserved: round(goalsReserved),
    goalContributions: round(goalContributions),
    committed: round(committed),
    dailySafe: round(dailySafe),
    daysRemaining,
    projectedVariableSpend: round(projectedVariableSpend),
    projectedLeftover: round(projectedLeftover),
    onPaceToOverspend,
    avgDailySpend: round(avgDailySpend),
    status,
    statusMessage,
    lines,
    unpaidBillsList,
    expectedIncomeList,
  };
}
