import { tallySays } from '../tallySays';
import { generateInsights } from '../insights';

const now = new Date(2026, 11, 24, 10, 0);
const m = (n) => `$${n}`;
const base = { status: 'safe', statusMessage: 'Comfortable for the rest of the month', availableToSpend: 500, dailySafe: 60, unpaidBillsList: [], expectedIncomeThisMonth: 0 };
const lines = (over = {}, more = {}) => tallySays({ data: { categories: [], txns: [], everLogged: true, has: { bill: true }, ...over, available: { ...base, ...over.available } }, m, now, ...more });
const keys = (l) => l.map((x) => x.key);

describe('what Tally says', () => {
  it('always has something to say, with something to do', () => {
    expect(keys(lines())).toEqual(['status-safe']);
    lines({ available: { unpaidBillsList: [{ name: 'Rent', date: '2026-12-01', amount: 9 }] } }).forEach((x) => {
      expect(x.text).toMatch(/[.?]$/);
      expect(x.action).toBeTruthy();
      expect(x.route || x.add).toBeTruthy();
    });
  });

  it('puts a missed bill before everything else', () => {
    const l = lines({ available: { status: 'danger', availableToSpend: -40, unpaidBillsList: [{ name: 'Phone', date: '2026-12-15', amount: 32 }] } });
    expect(keys(l).slice(0, 2)).toEqual(['late-Phone', 'short-Phone']);
    expect(l[0].text).toContain('Have you paid it?');
    expect(l[1].text).toBe('Phone is the biggest bill left, at $32. Could any of it wait?');
    expect(keys(lines({ available: { status: 'danger', availableToSpend: -40 } }))).toEqual(['short']);
  });

  it('promises a bill is covered only in a comfortable month', () => {
    const unpaidBillsList = [{ name: 'Power', date: '2026-12-25', amount: 84 }];
    expect(lines({ available: { unpaidBillsList } })[0].text).toBe('Power is due tomorrow. I’ve kept $84 aside for it.');
    expect(lines({ available: { unpaidBillsList, status: 'caution' } })[0].text).toBe('Power is due tomorrow. It is $84.');
    expect(keys(lines({ available: { unpaidBillsList: [{ name: 'Power', date: '2026-12-28', amount: 84 }] } }))).toEqual(['status-safe']);
  });

  it('asks for bills only from someone who has started and can add them', () => {
    expect(keys(lines({ has: {} }))).toContain('bills');
    expect(keys(lines({ has: {}, available: { status: 'new' } }))).not.toContain('bills');
    expect(keys(lines({ has: {} }, { canWrite: false }))).not.toContain('bills');
  });

  it('asks about today only in the evening, when nothing is logged and it can be', () => {
    const evening = new Date(2026, 11, 24, 18, 0);
    expect(keys(lines({}, { now: evening }))).toContain('today');
    expect(keys(lines())).not.toContain('today');
    expect(keys(lines({ txns: [{ date: '2026-12-24' }] }, { now: evening }))).not.toContain('today');
    expect(keys(lines({}, { now: evening, canWrite: false }))).not.toContain('today');
    expect(keys(lines({ everLogged: false }, { now: evening }))).not.toContain('today');
  });

  it('never praises in a tight month or before the pay is in', () => {
    const good = { totalIncome: 1000, net: 600 };
    expect(keys(lines(good))).toContain('kept');
    expect(keys(lines({ ...good, available: { status: 'caution' } }))).not.toContain('kept');
    expect(keys(lines({ ...good, available: { expectedIncomeThisMonth: 200 } }))).not.toContain('kept');
  });

  it('names the note on Home that would say the same thing twice', () => {
    const data = { categories: [{ name: 'Food', total: 120, budget: 100 }], txns: [], has: { bill: true }, totalIncome: 1000, net: 600, totalExpenses: 400, available: { ...base, onPaceToOverspend: true } };
    const titles = generateInsights(data).map((x) => x.title);
    const covers = tallySays({ data, m, now }).map((x) => x.covers).filter(Boolean);
    expect(covers).toHaveLength(3);
    covers.forEach((t) => expect(titles).toContain(t));
  });
});
