/** Bank and mobile-money messages, in the wording people really receive. */
import { parseTransactionSms } from '../smsParser';

const now = new Date(2026, 11, 23, 21);
const read = (text, defaultCurrency = 'KES') => {
  const r = parseTransactionSms(text, { defaultCurrency, now });
  return r && [r.type, r.amount, r.currency, r.note, r.date];
};

describe('M-PESA', () => {
  test('sent to a person', () => {
    expect(read('TLK4AB12CD Confirmed. Ksh500.00 sent to JOHN KAMAU 0712345678 on 22/12/26 at 4:05 PM. New M-PESA balance is Ksh1,234.50. Transaction cost, Ksh7.00.'))
      .toEqual(['expense', 500, 'KES', 'John Kamau', '2026-12-22']);
  });
  test('paid to a shop', () => {
    expect(read('TLK4AB12CE Confirmed. Ksh1,250.00 paid to NAIVAS SUPERMARKET. on 5/12/26 at 6:05 PM.New M-PESA balance is Ksh90.00.'))
      .toEqual(['expense', 1250, 'KES', 'Naivas Supermarket', '2026-12-05']);
  });
  test('a paybill', () => {
    expect(read('TLK4AB12CF Confirmed. Ksh2,500.00 sent to KPLC PREPAID for account 54401234567 on 20/12/26 at 8:12 AM New M-PESA balance is Ksh3,100.00.'))
      .toEqual(['expense', 2500, 'KES', 'KPLC Prepaid', '2026-12-20']);
  });
  test('airtime', () => {
    expect(read('TLK4AB12CG confirmed.You bought Ksh50.00 of airtime on 23/12/26 at 7:00 AM.New M-PESA balance is Ksh450.00.'))
      .toEqual(['expense', 50, 'KES', 'Airtime', '2026-12-23']);
  });
  test('cash from an agent', () => {
    expect(read('TLK4AB12CH Confirmed.on 19/12/26 at 3:00 PMWithdraw Ksh2,000.00 from 123456 - MAMA NJERI SHOP New M-PESA balance is Ksh100.00.'))
      .toEqual(['expense', 2000, 'KES', 'Cash withdrawal', '2026-12-19']);
  });
  test('money received', () => {
    expect(read('TLK4AB12CJ Confirmed.You have received Ksh3,000.00 from JANE WANJIRU 0722000000 on 21/12/26 at 9:00 AM New M-PESA balance is Ksh3,100.00.'))
      .toEqual(['income', 3000, 'KES', 'Jane Wanjiru', '2026-12-21']);
  });
});

describe('dates elsewhere', () => {
  test('month first in the US, words anywhere', () => {
    expect(read('You spent $45.20 at a store. Payment to TARGET on 12/05/26', 'USD')[4]).toBe('2026-12-05');
    expect(read('INR 2,000.00 debited, paid to SWIGGY on 18-Dec-26')[4]).toBe('2026-12-18');
  });
  test('no date, a wrong one or a future one is left for the person', () => {
    expect(read('Ksh100 sent to MARY')[4]).toBeNull();
    expect(read('Ksh100 sent to MARY on 31/02/26')[4]).toBeNull();
    expect(read('Ksh100 sent to MARY on 25/12/26')[4]).toBeNull();
  });
});
