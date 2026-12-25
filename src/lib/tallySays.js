import { wholePct } from './payoff';
import { toLocalISODate, daysUntil, formatDate } from './date';

/**
 * What Tally tells you on Home, most useful first. She speaks before being
 * asked, so every line must be true of the figures on the same screen, be worth
 * acting on, and say what to do next. The last line is always there, so she is
 * never left with nothing to say.
 *
 *   key     changes when what she says changes
 *   text    the sentence
 *   action  what tapping it does, in words, with `route` or `add`
 *   covers  the title of the "Worth knowing" note that would repeat it
 */
export function tallySays({ data, m, canWrite = true, now = new Date() }) {
  const { available: a, categories = [], txns = [], everLogged, has = {}, totalIncome = 0, net = 0 } = data;
  const lines = [];
  const say = (key, text, action, go, covers) => lines.push({ key, text, action, ...go, covers });
  const today = toLocalISODate(now);
  const bills = a.unpaidBillsList || [];
  const short = a.status === 'danger';

  const late = bills.filter((b) => b.date < today);
  if (late.length === 1) say(`late-${late[0].name}`, `${late[0].name} was due ${formatDate(late[0].date)}. Have you paid it?`, 'Check it', { route: 'upcoming' });
  else if (late.length) say(`late-${late.length}`, `${late.length} bills are past their date. ${late[0].name} is the oldest.`, 'Check them', { route: 'upcoming' });

  // The number above already says how short; she says where to start.
  const biggest = [...bills].sort((x, y) => y.amount - x.amount)[0];
  if (short && biggest) say(`short-${biggest.name}`, `${biggest.name} is the biggest bill left, at ${m(biggest.amount)}. Could any of it wait?`, 'See what’s coming', { route: 'upcoming' });
  else if (short) say('short', 'Let’s go through it together and see what can wait.', 'Show me the sum', { route: 'safe-to-spend' });
  else if (a.onPaceToOverspend && a.dailySafe > 0) say('pace', `At this pace the money runs out before the month does. About ${m(a.dailySafe)} a day keeps you on track.`, 'Show me the sum', { route: 'safe-to-spend' }, 'You may run short');

  const over = categories.filter((k) => k.budget > 0 && k.total > k.budget).sort((x, y) => (y.total - y.budget) - (x.total - x.budget))[0];
  if (over) say(`over-${over.name}`, `${over.name} is ${m(over.total - over.budget)} over its budget this month.`, 'Open budgets', { route: 'budget' }, `${over.name} is over budget`);

  const soon = bills.filter((b) => b.date >= today && daysUntil(b.date, now) <= 3)[0];
  if (soon) {
    const d = daysUntil(soon.date, now);
    // Only a comfortable month can promise the money is there.
    say(`soon-${soon.name}`, `${soon.name} is due ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}.${a.status === 'safe' ? ` I’ve kept ${m(soon.amount)} aside for it.` : ` It is ${m(soon.amount)}.`}`, 'See what’s coming', { route: 'upcoming' });
  }

  if (canWrite && everLogged && now.getHours() >= 17 && !txns.some((t) => t.date === today)) say('today', 'Did you spend anything today? Tell me while you still remember.', 'Add it', { add: true });
  if (canWrite && !has.bill && a.status !== 'new') say('bills', 'Tell me about your bills, and I can keep that money aside for you.', 'Add a bill', { route: 'upcoming' });
  // Only with all the pay in: before payday the share kept means little.
  if (a.status === 'safe' && totalIncome > 0 && net / totalIncome >= 0.2 && !a.expectedIncomeThisMonth) say('kept', `You still have ${wholePct((net / totalIncome) * 100)}% of what came in this month. Nicely done.`, 'See the month', { route: 'reports' }, 'You are keeping plenty');
  if (!short) say(`status-${a.status}`, `${a.statusMessage}.`, 'How I worked it out', { route: 'safe-to-spend' });
  return lines;
}
