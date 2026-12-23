/**
 * Saving what someone typed during setup.
 *
 * The old version lived in the navigator and wrote columns that do not exist
 * (`description` on expenses, `balance` on debts, `type` on categories), then
 * logged the errors only in development. People were congratulated on a first
 * transaction that was never saved. So:
 *
 *  - rows are built here, by plain functions, and a test checks every column
 *    against COLUMNS below;
 *  - every write is checked;
 *  - `progress` remembers what was saved, so "Try again" never saves twice.
 */
import { toLocalISODate, parseLocalDate } from './date';
import { advanceDate } from './recurring';
import { DEFAULT_CATEGORIES } from './categoryLook';

/** Columns that exist in the database, for every table written here. */
export const COLUMNS = {
  accounts: ['user_id', 'name', 'type', 'initial_balance', 'color', 'is_active', 'currency'],
  recurring_transactions: ['user_id', 'type', 'amount', 'description', 'category', 'frequency', 'next_due', 'account_id', 'is_active'],
  bills: ['user_id', 'name', 'amount', 'due_day', 'frequency', 'is_active', 'currency'],
  expenses: ['user_id', 'amount', 'date', 'category', 'note', 'account_id', 'amount_usd'],
  categories: ['user_id', 'name', 'icon', 'color', 'is_need'],
};

const ACCOUNT_DEFAULTS = {
  bank: { name: 'Bank account', color: '200 70% 50%' },
  cash: { name: 'Cash', color: '158 64% 45%' },
  savings: { name: 'Savings', color: '262 52% 56%' },
  credit: { name: 'Credit card', color: '350 70% 55%' },
};

/** Which standard category a quick answer belongs to. */
const FIRST_EXPENSE_CATEGORY = {
  coffee: 'Dining Out',
  lunch: 'Dining Out',
  snack: 'Food & Groceries',
  groceries: 'Food & Groceries',
  transport: 'Transport',
};
export const categoryForFirstExpense = (what) => FIRST_EXPENSE_CATEGORY[String(what || '').trim().toLowerCase()] || 'Other';

/**
 * A pay date that is still ahead. Today's pay is already in the balance the
 * person just typed, so counting it again would double it.
 */
export function nextPayDate(iso, frequency, now = new Date()) {
  const today = toLocalISODate(now);
  let next = parseLocalDate(iso) ? iso : advanceDate(today, frequency);
  for (let i = 0; next <= today && i < 400; i++) next = advanceDate(next, frequency);
  return next;
}

/**
 * answers: { accountType, balance, payAmount, payFrequency, payDate,
 *            billName, billAmount, billDay, firstAmount, firstWhat }
 * Amounts are numbers. Anything left out is simply not saved.
 */
export function buildSeed({ userId, currency, answers = {}, now = new Date(), usd = null }) {
  const type = ACCOUNT_DEFAULTS[answers.accountType] ? answers.accountType : 'bank';
  const amount = (n) => (Number(n) > 0 ? Math.round(Number(n) * 100) / 100 : 0);
  const pay = amount(answers.payAmount);
  const bill = amount(answers.billAmount);
  const first = amount(answers.firstAmount);
  const frequency = answers.payFrequency || 'monthly';
  const what = String(answers.firstWhat || '').trim();
  // The balance they typed is what is there NOW, after this expense. The ledger
  // works forward from an opening balance, so open it from just before.
  const typed = amount(answers.balance);
  const opening = type === 'credit' ? Math.max(0, typed - first) : typed + first;
  return {
    account: {
      user_id: userId, name: ACCOUNT_DEFAULTS[type].name, type,
      initial_balance: Math.round(opening * 100) / 100, color: ACCOUNT_DEFAULTS[type].color, is_active: true, currency,
    },
    income: pay ? {
      user_id: userId, type: 'income', amount: pay, description: 'Pay', category: 'Income',
      frequency, next_due: nextPayDate(answers.payDate, frequency, now), is_active: true,
    } : null,
    bill: bill ? {
      user_id: userId, name: String(answers.billName || '').trim() || 'Monthly bill', amount: bill,
      due_day: Math.min(31, Math.max(1, Number(answers.billDay) || 1)), frequency: 'monthly', is_active: true, currency,
    } : null,
    expense: first ? {
      user_id: userId, amount: first, date: toLocalISODate(now), category: categoryForFirstExpense(what),
      note: what || null, amount_usd: usd == null ? null : usd,
    } : null,
  };
}

/** What Safe to Spend needs to preview the number before anything is saved. */
export function previewInputs(seed, now = new Date()) {
  const { account, income, bill, expense } = seed;
  const spent = expense ? expense.amount : 0;
  const spending = account.type === 'bank' || account.type === 'cash';
  return {
    liquidBalance: spending ? account.initial_balance - spent : 0,
    cards: account.type === 'credit' ? [{ name: account.name, amount: account.initial_balance + spent }] : [],
    // Pay into savings never reaches a spending account.
    recurring: income && spending ? [income] : [],
    bills: bill ? [{ id: 'new', ...bill, created_at: now.toISOString() }] : [],
  };
}

/**
 * Save the rows in order. `progress` is a plain object the caller keeps between
 * tries: rows already saved are not saved again, and are updated if the person
 * went back and changed the answer. Resolves to { ok, error, expenseSaved }.
 */
export async function saveSeed(client, seed, progress = {}) {
  const save = async (key, table, base, extra = {}) => {
    if (!base) return null;
    const row = { ...base, ...extra };
    const text = JSON.stringify(row);
    const before = progress[key];
    if (before && before.text === text) return null;
    if (before) {
      const { error } = await client.from(table).update(row).eq('id', before.id);
      if (!error) before.text = text;
      return error || null;
    }
    const { data, error } = await client.from(table).insert(row).select('id').single();
    if (error) return error;
    progress[key] = { id: data?.id, text };
    return null;
  };
  const done = (error) => ({ ok: !error, error: error || null, expenseSaved: !!progress.expense });
  try {
    let error = await save('account', 'accounts', seed.account);
    if (error) return done(error);
    const at = { account_id: progress.account.id };
    error = (await save('income', 'recurring_transactions', seed.income, at))
      || (await save('bill', 'bills', seed.bill))
      || (await save('expense', 'expenses', seed.expense, at));
    return done(error);
  } catch (error) {
    return done(error);
  }
}

/**
 * Give someone with no categories the standard set, so budgets work from day
 * one. Never adds to an existing list. Returns how many were added.
 */
export async function addStandardCategories(client, userId) {
  const { count, error } = await client.from('categories').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  if (error || count > 0) return 0;
  const { error: writeError } = await client.from('categories')
    .insert(DEFAULT_CATEGORIES.map((k) => ({ user_id: userId, ...k })));
  if (writeError) throw writeError;
  return DEFAULT_CATEGORIES.length;
}
