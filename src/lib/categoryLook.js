/**
 * The standard categories, and how a category looks when all we have is a name.
 *
 * Same list as the web app's DEFAULT_CATEGORIES (src/types/finance.ts). Expenses
 * store their category by name, so a transaction can be drawn with a sensible
 * icon even before the person has any category rows of their own.
 */
import { normalizeIcon } from './icons';

export const DEFAULT_CATEGORIES = [
  { name: 'Rent/Mortgage', icon: 'home', color: '262 52% 56%', is_need: true },
  { name: 'Food & Groceries', icon: 'shopping', color: '38 92% 50%', is_need: true },
  { name: 'Transport', icon: 'car', color: '200 70% 50%', is_need: true },
  { name: 'Utilities', icon: 'zap', color: '168 65% 38%', is_need: true },
  { name: 'Healthcare', icon: 'heart', color: '4 76% 58%', is_need: true },
  { name: 'Insurance', icon: 'shield', color: '220 60% 50%', is_need: true },
  { name: 'Phone/Internet', icon: 'smartphone', color: '190 70% 45%', is_need: true },
  { name: 'Entertainment', icon: 'film', color: '330 70% 50%', is_need: false },
  { name: 'Shopping', icon: 'package', color: '280 60% 50%', is_need: false },
  { name: 'Dining Out', icon: 'utensils', color: '25 85% 55%', is_need: false },
  { name: 'Subscriptions', icon: 'tv', color: '350 70% 55%', is_need: false },
  { name: 'Personal Care', icon: 'sparkles', color: '300 60% 55%', is_need: false },
  { name: 'Education', icon: 'graduationCap', color: '210 70% 50%', is_need: false },
  { name: 'Gifts & Donations', icon: 'gift', color: '340 65% 55%', is_need: false },
  { name: 'Other', icon: 'tag', color: '220 14% 50%', is_need: false },
];

// Names used by the app itself or common older ones.
const EXTRA = {
  bills: ['receipt', '38 92% 50%'],
  'debt payment': ['creditCard', '350 70% 55%'],
  withdrawal: ['banknote', '200 70% 50%'],
  uncategorized: ['tag', '220 14% 50%'],
  groceries: ['shopping', '38 92% 50%'],
  food: ['utensils', '25 85% 55%'],
  dining: ['utensils', '25 85% 55%'],
  rent: ['home', '262 52% 56%'],
  salary: ['banknote', '158 64% 45%'],
  income: ['banknote', '158 64% 45%'],
  deposit: ['banknote', '158 64% 45%'],
  freelance: ['briefcase', '158 64% 45%'],
  gift: ['gift', '340 65% 55%'],
};

const byName = {};
DEFAULT_CATEGORIES.forEach((k) => { byName[k.name.toLowerCase()] = [k.icon, k.color]; });

/**
 * `own` is the person's categories: [{ name, icon, color }]. Theirs win, then
 * the standard look for that name, then a neutral tag.
 */
export function categoryLook(name, own = []) {
  const key = String(name || '').trim().toLowerCase();
  const mine = own.find((x) => String(x.name || '').trim().toLowerCase() === key);
  if (mine) return { icon: normalizeIcon(mine.icon, 'tag'), color: mine.color || '220 14% 50%' };
  const std = byName[key] || EXTRA[key];
  return std ? { icon: std[0], color: std[1] } : { icon: 'tag', color: '220 14% 50%' };
}
