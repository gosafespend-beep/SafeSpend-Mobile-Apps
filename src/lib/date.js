// Local-time date helpers.
//
// The bug this fixes: `someDate.toISOString().split('T')[0]` yields a UTC
// YYYY-MM-DD. For a user east/west of UTC (e.g. Kenya, UTC+3) that can be the
// wrong calendar day — so month/period boundaries and "today" defaults land in
// the wrong day/month. These helpers format in the device's LOCAL time, which is
// what the user perceives as "today". (Full timestamps sent to timestamptz
// columns should still use toISOString — those are correctly UTC.)

/** Device-local YYYY-MM-DD for a Date (defaults to now). */
export function toLocalISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Today, device-local, as YYYY-MM-DD. */
export function todayISO() {
  return toLocalISODate(new Date());
}

/**
 * A stored YYYY-MM-DD as a Date at LOCAL midnight.
 *
 * `new Date('2026-12-21')` is UTC midnight, which is the evening of the 20th
 * anywhere in the Americas, so dates showed a day early there and a deadline on
 * the 1st showed the previous month. Returns null for anything unusable.
 */
export function parseLocalDate(iso) {
  if (iso instanceof Date) return iso;
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Whole days from today to an ISO date; negative when it has passed. */
export function daysUntil(iso, now = new Date()) {
  const d = parseLocalDate(iso);
  if (!d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d - today) / 86400000);
}

/** Add months without overflowing: 31 Aug + 6 = 28 Feb, not 3 Mar. */
export function addMonthsISO(months, from = new Date()) {
  const y = from.getFullYear();
  const m = from.getMonth() + months;
  const last = new Date(y, m + 1, 0).getDate();
  return toLocalISODate(new Date(y, m, Math.min(from.getDate(), last)));
}

/*
 * Display preferences, set by SettingsContext (same pattern as setDefaultCents)
 * so every date in the app follows the "Date format" and "Start of week" rows
 * in Settings. Both used to save and do nothing.
 */
let _dateFormat = 'MM/DD/YYYY';
let _weekStart = 0;
export function setDateFormat(f) { _dateFormat = f || 'MM/DD/YYYY'; }
export function setWeekStart(v) { _weekStart = v === 'monday' ? 1 : 0; }
export function weekStartsOn() { return _weekStart; }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function monthName(m, { short = false } = {}) {
  const n = MONTHS[((m % 12) + 12) % 12];
  return short ? n.slice(0, 3) : n;
}

/** Weekday headings in the order the user's week starts. */
export function weekdayLabels(len = 1) {
  return DAYS.map((_, i) => DAYS[(i + _weekStart) % 7].slice(0, len));
}

/** Blank cells before the 1st in a month grid, honouring Start of week. */
export function leadingBlanks(year, month) {
  return (new Date(year, month, 1).getDay() - _weekStart + 7) % 7;
}

/**
 * A date the way the user asked to see it.
 *   short  "Dec 21" / "21 Dec"     lists and rows
 *   medium "Dec 21, 2026"          detail screens
 *   long   "Mon, December 21, 2026"
 *   month  "Dec 2026"
 *   numeric "12/21/2026"
 */
export function formatDate(value, style = 'short') {
  const d = parseLocalDate(value);
  if (!d) return '';
  const y = d.getFullYear();
  const day = d.getDate();
  const mon = MONTHS[d.getMonth()];
  const dayFirst = _dateFormat.startsWith('DD');
  const iso = _dateFormat.startsWith('YYYY');
  if (style === 'month') return `${mon.slice(0, 3)} ${y}`;
  if (style === 'monthLong') return `${mon} ${y}`;
  if (style === 'numeric' || (iso && style === 'medium')) {
    const dd = String(day).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    if (iso) return `${y}-${mm}-${dd}`;
    return dayFirst ? `${dd}/${mm}/${y}` : `${mm}/${dd}/${y}`;
  }
  const m = style === 'long' ? mon : mon.slice(0, 3);
  const md = dayFirst ? `${day} ${m}` : `${m} ${day}`;
  if (style === 'short') return md;
  const full = dayFirst ? `${md} ${y}` : `${md}, ${y}`;
  return style === 'long' ? `${DAYS[d.getDay()].slice(0, 3)}, ${full}` : full;
}

/** "Today", "Yesterday", or the short date. */
export function dayLabel(iso, now = new Date()) {
  const diff = daysUntil(iso, now);
  if (diff === 0) return `Today, ${formatDate(iso)}`;
  if (diff === -1) return `Yesterday, ${formatDate(iso)}`;
  const d = parseLocalDate(iso);
  return d && d.getFullYear() !== now.getFullYear() ? formatDate(iso, 'medium') : formatDate(iso);
}
