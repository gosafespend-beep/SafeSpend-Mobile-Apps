import { forOwner, fitTable } from '../backupRows';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const me = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const other = 'bbbbbbbb-2222-4222-9222-bbbbbbbbbbbb';
const T = ['categories', 'expenses', 'budgets'];
const made = (user_id) => ({
  categories: [{ id: id(1), user_id, name: 'Food' }],
  expenses: [{ id: id(2), user_id, category: id(1), receipt_url: 'x/1.jpg' }, { id: id(3), user_id, category: 'Fuel' }],
  budgets: [{ id: id(4), user_id, category_id: id(1) }],
});

describe('a backup restored into another login', () => {
  const out = forOwner(made(other), T, me);
  it('gives every row its own id and keeps the links', () => {
    const cat = out.categories[0].id;
    expect(cat).not.toBe(id(1));
    expect(cat).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(out.expenses[0].category).toBe(cat);
    expect(out.budgets[0].category_id).toBe(cat);
    expect(out.expenses[1].category).toBe('Fuel');
    expect(out.expenses[0].receipt_url).toBeNull();
    expect(new Set(T.flatMap((t) => out[t].map((r) => r.user_id)))).toEqual(new Set([me]));
  });
  it('gives the same ids again, so restoring twice adds nothing', () => expect(forOwner(made(other), T, me)).toEqual(out));
  it('changes nothing for the same login', () => expect(forOwner(made(me), T, me)).toEqual(made(me)));
});

describe('rows that are already there under another id', () => {
  it('joins a category of the same name, and what points to it follows', () => {
    const ids = new Map();
    expect(fitTable('categories', [{ id: id(1), name: 'Food ' }], [{ id: id(9), name: 'food' }], ids)[0].id).toBe(id(9));
    expect(fitTable('expenses', [{ id: id(2), category: id(1) }], [], ids)[0].category).toBe(id(9));
    expect(fitTable('budgets', [{ id: id(4), category_id: id(1) }], [{ id: id(8), category_id: id(9) }], ids)[0]).toEqual({ id: id(8), category_id: id(9) });
  });
  it('leaves a category that still has its own id alone', () => {
    const now = [{ id: id(9), name: 'Food' }, { id: id(1), name: 'Food' }];
    expect(fitTable('categories', [{ id: id(1), name: 'Food' }], now, new Map())[0].id).toBe(id(1));
  });
  it('never writes one id twice', () => {
    const now = [{ id: id(1), date: '2026-01-01' }];
    const rows = fitTable('networth_snapshots', [{ id: id(1), date: '2026-01-02' }, { id: id(5), date: '2026-01-01' }], now, new Map());
    expect(rows[1].id).toBe(id(1));
    expect(rows[0].id).not.toBe(id(1));
  });
});
