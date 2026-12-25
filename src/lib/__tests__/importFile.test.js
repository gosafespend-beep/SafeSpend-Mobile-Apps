import { parseCsv, autoMapColumns, fromHeadings, isDayFirst, readDate, onlyNew } from '../importFile';

jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('../supabase', () => ({ supabase: {} }));
const { rowsToTransactions } = require('../dataManagement');

const read = (text, dayFirst) => { const [head, ...rows] = fromHeadings(parseCsv(text)); return rowsToTransactions(rows, autoMapColumns(head), dayFirst); };

describe('the rows of a file', () => {
  it('keeps commas, quotes and line breaks inside a quoted field', () => {
    expect(parseCsv('\uFEFFDate,Note\r\n2026-12-01,"Naivas, ""Westlands""\nTill 4"\r\n\r\n')).toEqual([['Date', 'Note'], ['2026-12-01', 'Naivas, "Westlands"\nTill 4']]);
  });
  it('reads files separated by semicolons', () => {
    expect(read('Date;Description;Amount\n01/12/2026;Coffee;-4,50')).toEqual([{ date: '2026-12-01', type: 'expense', amount: 4.5, category: 'Uncategorized', note: 'Coffee' }]);
  });
});

describe('an M-Pesa statement', () => {
  const file = 'MPESA STATEMENT\nCustomer Name,Test Person\nReceipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn,Balance\n'
    + 'A1,2026-12-13 18:20:11,Pay Bill to KPLC,Completed,,"-1,250.00",900.00\nA2,2026-12-12 08:01:00,Funds received,Completed,"3,000.00",,2150.00';
  it('is read from its headings, with money in and money out', () => {
    expect(read(file)).toEqual([
      { date: '2026-12-13', type: 'expense', amount: 1250, category: 'Uncategorized', note: 'Pay Bill to KPLC' },
      { date: '2026-12-12', type: 'income', amount: 3000, category: 'Income', note: 'Funds received' },
    ]);
  });
});

describe('dates', () => {
  it('lets the whole file say which number is the day', () => {
    expect(read('Date,Amount\n05/12/2026,-10\n25/12/2026,-10', false).map((r) => r.date)).toEqual(['2026-12-05', '2026-12-25']);
    expect(read('Date,Amount\n12/05/2026,-10\n12/25/2026,-10', true).map((r) => r.date)).toEqual(['2026-12-05', '2026-12-25']);
  });
  it('goes by how the person writes dates when the file does not say', () => {
    expect(isDayFirst(['05/12/2026'], true)).toBe(true);
    expect(isDayFirst(['05/12/2026'], false)).toBe(false);
  });
  it.each([
    ['2026-12-25', '2026-12-25'], ['2026-12-25T10:00:00Z', '2026-12-25'], ['2026/12/25', '2026-12-25'], ['20261225', '2026-12-25'],
    ['25/12/2026 14:05', '2026-12-25'], ['25-12-26', '2026-12-25'], ['25.12.2026', '2026-12-25'],
    ['25 Dec 2026', '2026-12-25'], ['25-Dec-26', '2026-12-25'], ['Fri, 25th December 2026', '2026-12-25'], ['Dec 25, 2026', '2026-12-25'],
    ['31/02/2026', null], ['Total', null], ['', null], [null, null], ['1234.56', null],
  ])('%s', (written, iso) => expect(readDate(written)).toBe(iso));
});

describe('in or out', () => {
  it('goes by the sign, and takes a list with no minus as spending', () => {
    expect(read('Date,Amount\n2026-12-01,-5\n2026-12-02,9').map((r) => r.type)).toEqual(['expense', 'income']);
    expect(read('Date,Amount\n2026-12-01,5\n2026-12-02,9').map((r) => r.type)).toEqual(['expense', 'expense']);
  });
  it('believes the column that says so', () => {
    expect(read('Date,Amount,Type\n2026-12-01,5,DR\n2026-12-02,9,CR\n2026-12-03,9,Income').map((r) => r.type)).toEqual(['expense', 'income', 'income']);
  });
});

describe('what is already there', () => {
  const fare = { type: 'expense', date: '2026-12-01', amount: 50 };
  const had = { account_id: 'a', date: '2026-12-01', amount: '50.00' };
  it('keeps two equal fares on one day, and adds neither twice', () => {
    expect(onlyNew([fare, fare], 'a', {})).toEqual({ fresh: [fare, fare], skipped: 0 });
    expect(onlyNew([fare, fare], 'a', { expenses: [had] })).toEqual({ fresh: [fare], skipped: 1 });
    expect(onlyNew([fare, fare], 'a', { expenses: [had, had] })).toEqual({ fresh: [], skipped: 2 });
  });
  it('does not mix up accounts, or money in with money out', () => {
    expect(onlyNew([fare], 'b', { expenses: [had] }).skipped).toBe(0);
    expect(onlyNew([fare], 'a', { incomes: [had] }).skipped).toBe(0);
  });
});
