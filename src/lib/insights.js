import { wholePct } from './payoff';

/**
 * Plain sentences about this month for Home, from the same figures Home shows.
 * Each one says what happened and, where there is one, the number behind it.
 * Problems first, three at most.
 */
export function generateInsights(d) {
  if (!d) return [];
  const {
    totalIncome = 0, totalExpenses = 0, net = 0, categories = [],
    prevMonthExpenses = 0, categoryBaselines = {}, available,
  } = d;
  const out = [];
  const add = (type, title, message) => out.push({ type, title, message });

  if (available?.onPaceToOverspend) {
    add('warning', 'You may run short', 'At your usual pace, the money runs out before the month does.');
  }
  // Mid-month this is only news once all the pay expected has arrived.
  if (totalIncome > 0 && net < 0 && !available?.expectedIncomeThisMonth) {
    add('warning', 'More out than in', 'You have spent more than you earned this month.');
  }

  categories.filter((k) => k.budget > 0).forEach((k) => {
    const pct = Math.round((k.total / k.budget) * 100);
    if (k.total > k.budget) add('warning', `${k.name} is over budget`, pct > 100 ? `You have used ${pct}% of this month’s limit.` : 'Only just past this month’s limit.');
    else if (k.total === k.budget) return; // a fixed cost paid in full is not news
    else if (pct > 80) add('info', `${k.name} is close to its limit`, `You have used ${pct}% of it.`);
  });

  if (prevMonthExpenses > 0 && totalExpenses > 0) {
    const change = Math.round(((totalExpenses - prevMonthExpenses) / prevMonthExpenses) * 100);
    if (change >= 15) add('info', 'Spending is up', `${change}% more than by this day last month.`);
    else if (change <= -15) add('success', 'Spending is down', `${-change}% less than by this day last month.`);
  }

  categories.forEach((k) => {
    const usual = categoryBaselines[k.name];
    // Small change always swings a lot; leave out anything under 5% of spending.
    if (usual > 0 && k.total > usual * 1.5 && k.total > totalExpenses * 0.05) {
      add('info', `More on ${k.name} than usual`, `${Math.round(((k.total - usual) / usual) * 100)}% above your normal month.`);
    }
  });

  if (totalIncome > 0 && net / totalIncome >= 0.2) {
    add('success', 'You are keeping plenty', `${wholePct((net / totalIncome) * 100)}% of this month’s income is still yours.`);
  } else if (!totalIncome && totalExpenses > 0 && !available?.expectedIncomeThisMonth) {
    add('tip', 'Add your income', 'Then you can see how much of it you keep.');
  }

  const seen = new Set();
  const rank = { warning: 0, info: 1, success: 2, tip: 3 };
  return out
    .filter((o) => !seen.has(o.title) && seen.add(o.title))
    .sort((a, b) => rank[a.type] - rank[b.type])
    .slice(0, 3);
}
