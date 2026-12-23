/**
 * When a bill is due, in one place.
 *
 * Bills repeat monthly on `due_day`. Two rules live here so the calendar, the
 * bell, reminders and Safe to Spend can never disagree:
 *
 * 1. Short months clamp: the 31st becomes the 30th, 28th or 29th.
 * 2. A bill's first due date is the first one ON OR AFTER the day it was added.
 *    Adding rent (due the 1st) on the 19th used to make it "18 days overdue"
 *    the moment it was saved.
 */
import { toLocalISODate } from './date';

const lastDay = (year, month) => new Date(year, month + 1, 0).getDate();

/** The day of this month a bill falls on. */
export function dueDayIn(bill, year, month) {
  const day = Number(bill.due_day) || 1;
  return Math.min(Math.max(1, day), lastDay(year, month));
}

/** Is there an instalment of this bill in the given month (0-based)? */
export function billAppliesTo(bill, year, month) {
  if (!bill.created_at) return true;
  const created = new Date(bill.created_at);
  if (Number.isNaN(created.getTime())) return true;
  const due = toLocalISODate(new Date(year, month, dueDayIn(bill, year, month)));
  return due >= toLocalISODate(created);
}

/** First date a newly added bill will be due, for telling the user up front. */
export function firstDueDate(dueDay, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const thisMonth = dueDayIn({ due_day: dueDay }, y, m);
  if (thisMonth >= now.getDate()) return toLocalISODate(new Date(y, m, thisMonth));
  return toLocalISODate(new Date(y, m + 1, dueDayIn({ due_day: dueDay }, y, m + 1)));
}

/**
 * A month's items by day, with what still needs someone first: late and coming
 * days, then the days that are over and settled. `today` null keeps them all in
 * one run, for a single chosen day.
 */
export function splitByDone(items, today) {
  const byDay = (list) => {
    const map = new Map();
    list.forEach((i) => { if (!map.has(i.date)) map.set(i.date, []); map.get(i.date).push(i); });
    return [...map.entries()];
  };
  const settled = (i) => !!today && i.date < today && (i.state === 'paid' || i.state === 'recorded');
  return { days: byDay(items.filter((i) => !settled(i))), behind: byDay(items.filter(settled)) };
}
