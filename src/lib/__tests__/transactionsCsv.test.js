import { transactionsCsv } from '../transactionsCsv';

const cat = '11111111-1111-4111-8111-111111111111';
const lines = (csv) => csv.replace('\uFEFF', '').split('\r\n');

describe('the spreadsheet export', () => {
  const csv = transactionsCsv({
    currency: 'GBP',
    accounts: [{ id: 'k', name: 'Bank KES', currency: 'KES' }, { id: 'u', name: 'Bank USD', currency: 'USD' }],
    categories: [{ id: cat, name: 'Groceries' }],
    expenses: [{ date: '2026-07-02', amount: 1450, category: cat, note: 'He said "hi"', account_id: 'k' }, { date: '2026-07-01', amount: 3, category: 'Fuel', note: null, account_id: null }],
    incomes: [{ date: '2026-07-03', amount: 50, source: 'Pay', note: '', account_id: 'u' }],
  });

  it('puts the currency and the account beside every amount', () => {
    expect(lines(csv)).toEqual([
      '"Date","Type","Amount","Currency","Category","Note","Account"',
      '"2026-07-03","Income","50","USD","Pay","","Bank USD"',
      '"2026-07-02","Expense","1450","KES","Groceries","He said ""hi""","Bank KES"',
      '"2026-07-01","Expense","3","GBP","Fuel","",""',
    ]);
  });

  it('opens as UTF-8 in Excel, and copes with no entries', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines(transactionsCsv({}))).toHaveLength(1);
  });
});
