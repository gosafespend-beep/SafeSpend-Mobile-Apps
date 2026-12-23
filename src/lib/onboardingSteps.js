/**
 * The onboarding sequence, mobile.
 *
 * Six screens. It was twenty-one, one question each, and of 68 people who got
 * through it only 6 ever logged anything: the flow used up the patience the
 * product needed. Each screen now asks the two or three things that belong
 * together, and every answer changes the number on the reveal.
 *
 * Goals, debts and extra categories moved to the "Get set up" list on Home.
 * The notification question moved to Home too, where it appears once there is
 * a bill to be reminded about.
 */

export const CHAPTERS = ['Your money', 'What comes in', 'What goes out', 'Your number'];

export const STEP_DEFS = [
  { id: 'currency', chapter: 0, kind: 'choice', title: 'Which currency do you use?', subtitle: 'You can still add accounts in other currencies later.', fromWelcome: false },
  { id: 'account', chapter: 0, kind: 'form', title: 'Where’s your spending money?', subtitle: 'The account you pay for things from. A rough balance is fine.' },
  { id: 'pay', chapter: 1, kind: 'form', title: 'When do you get paid?', subtitle: 'Take-home pay, as it lands in your account.' },
  { id: 'bill', chapter: 2, kind: 'form', title: 'What’s your biggest monthly bill?', subtitle: 'We hold it back until you’ve paid it. Add the rest later.' },
  { id: 'reveal', chapter: 3, kind: 'reveal', title: 'Safe to Spend' },
  { id: 'first-expense', chapter: 3, kind: 'form', title: 'What did you last spend money on?', subtitle: 'A coffee counts. Logging as you go is what keeps your number right.' },
];

export const BILL_SUGGESTIONS = ['Rent', 'Mortgage', 'Car loan', 'Childcare', 'Insurance', 'Phone'];
export const FIRST_EXPENSE_SUGGESTIONS = ['Coffee', 'Lunch', 'Groceries', 'Transport', 'Snack'];

export function stepsFor(fromWelcome) {
  return STEP_DEFS.filter((s) => !(fromWelcome && s.fromWelcome === false));
}

export const ACCOUNT_OPTIONS = [
  { id: 'bank', label: 'Bank', icon: 'landmark', tone: '200 70% 50%', balanceLabel: 'What’s in it now' },
  { id: 'cash', label: 'Cash', icon: 'banknote', tone: '158 64% 45%', balanceLabel: 'How much you have' },
  { id: 'credit', label: 'Credit card', icon: 'creditCard', tone: '350 70% 55%', balanceLabel: 'What you owe on it' },
];

export const FREQUENCY_OPTIONS = [
  { id: 'monthly', label: 'Monthly', amountLabel: 'How much each month' },
  { id: 'biweekly', label: 'Every 2 weeks', amountLabel: 'How much each payday' },
  { id: 'weekly', label: 'Weekly', amountLabel: 'How much each week' },
];
