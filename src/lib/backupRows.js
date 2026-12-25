/**
 * Fitting the rows of a backup into an account.
 *
 * Nothing here talks to the server. dataManagement does, one table at a time.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex = (id) => id.replace(/-/g, '').toLowerCase();
const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
const xor = (a, b) => a.split('').map((ch, i) => (parseInt(ch, 16) ^ parseInt(b[i], 16)).toString(16)).join('');

/** The same id every time for the same row and person, so a second restore changes nothing. */
const idFor = (id, from, to) => dashed(xor(xor(hex(id), hex(from)), hex(to)));
const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/** Swap ids wherever a row mentions them: links, and the category of an expense. */
const swapIds = (row, ids) => {
  if (!ids.size) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = typeof v === 'string' && ids.has(v) ? ids.get(v) : v;
  return out;
};

/**
 * A backup made by one login and restored into another. The first login may
 * still own rows with these ids, so every row gets an id of its own here.
 */
export function forOwner(data, tables, userId) {
  const ids = new Map();
  for (const t of tables) {
    for (const r of data[t] || []) {
      if (r.user_id && r.user_id !== userId && UUID.test(r.user_id) && UUID.test(r.id)) ids.set(r.id, idFor(r.id, r.user_id, userId));
    }
  }
  const out = {};
  for (const t of tables) {
    out[t] = (Array.isArray(data[t]) ? data[t] : []).map((r) => {
      const row = { ...swapIds(r, ids), user_id: userId };
      // The photo is in the other login's private folder and can't be opened from here.
      if (r.receipt_url && r.user_id && r.user_id !== userId) row.receipt_url = null;
      return row;
    });
  }
  return out;
}

const name = (r) => String(r.name || '').trim().toLowerCase() || null;

/**
 * What makes two rows the same thing even when their ids differ. The database
 * allows one budget per category, one balance record per day, and so on;
 * two categories called Groceries are allowed but nobody wants them.
 */
const SAME = {
  categories: { of: name, onlyIfNew: true },
  income_categories: { of: name, onlyIfNew: true },
  budgets: { of: (r) => r.category_id },
  debts: { of: (r) => r.linked_credit_account_id },
  bill_statuses: { of: (r) => `${r.bill_id}|${r.month}|${r.year}` },
  networth_snapshots: { of: (r) => r.date },
};
export const hasTwins = (table) => !!SAME[table];

/**
 * One table's rows, ready to write. `ids` holds the ids changed so far and
 * grows here, so later tables follow. A row that is the same thing as one
 * already there takes that one's id and updates it, rather than clashing.
 */
export function fitTable(table, rows, current, ids) {
  const linked = rows.map((r) => swapIds(r, ids));
  const rule = SAME[table];
  if (!rule) return linked;
  const there = new Map();
  for (const r of current) { const k = rule.of(r); if (k && !there.has(k)) there.set(k, r.id); }
  const currentIds = new Set(current.map((r) => r.id));
  const taken = new Set();
  const settle = (r, id) => { taken.add(id); if (id !== r.id) ids.set(r.id, id); return { ...r, id }; };
  const twin = (r) => {
    if (rule.onlyIfNew && currentIds.has(r.id)) return r.id;
    const id = there.get(rule.of(r));
    return id && !taken.has(id) ? id : null;
  };
  // Twins first, so none of them finds its place taken.
  const done = linked.map((r) => { const id = twin(r); return id ? settle(r, id) : null; });
  return done.map((d, i) => d || settle(linked[i], taken.has(linked[i].id) ? newId() : linked[i].id));
}
