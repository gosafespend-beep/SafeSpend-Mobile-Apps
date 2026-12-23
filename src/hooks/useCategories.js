import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll } from '../lib/query';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useKept, sharedLoad } from '../lib/kept';
import { normalizeIcon } from '../lib/icons';
import { toLocalISODate } from '../lib/date';

function monthStart() {
  const d = new Date();
  return toLocalISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}

const NONE = { expense: [], income: [] };

async function readCategories(uid) {
  const start = monthStart();
  const [exCatRes, inCatRes, expRes, incRes] = await queryAll([
    supabase.from('categories').select('id, name, icon, color, is_need').eq('user_id', uid).order('name'),
    supabase.from('income_categories').select('id, name, icon, color').eq('user_id', uid).order('name'),
    supabase.from('expenses').select('category').eq('user_id', uid).gte('date', start),
    supabase.from('incomes').select('source').eq('user_id', uid).gte('date', start),
  ]);
  const expCount = {};
  (expRes.data || []).forEach((e) => { const k = e.category || 'Uncategorized'; expCount[k] = (expCount[k] || 0) + 1; });
  const incCount = {};
  (incRes.data || []).forEach((i) => { const k = i.source || 'Income'; incCount[k] = (incCount[k] || 0) + 1; });
  const mapWith = (rows, counts) =>
    (rows || []).map((cat) => ({
      id: cat.id, name: cat.name, icon: normalizeIcon(cat.icon, 'tag'), color: cat.color || '168 76% 42%',
      isNeed: !!cat.is_need, count: (counts[cat.name] || 0) + (counts[cat.id] || 0),
    }));
  return { expense: mapWith(exCatRes.data, expCount), income: mapWith(inCatRes.data, incCount) };
}

/**
 * Expense + income categories, each with this month's transaction count.
 * Expense counts match expenses.category (name); income counts match incomes.source.
 */
export function useCategories() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const [data, setData] = useKept(`${user?.id}:categories`, NONE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const uid = user?.id;
  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      setData(await sharedLoad(`${uid}:categories`, tick, () => readCategories(uid)));
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, tick, setData]);

  useEffect(() => { load(); }, [load]);

  return { data, loading, error, reload: load };
}
