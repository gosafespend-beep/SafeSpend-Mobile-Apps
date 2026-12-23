import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, allRows } from '../lib/query';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { computeBalances } from '../lib/balances';
import { cacheGet, cacheSet } from '../lib/cache';
import { useKept, sharedLoad } from '../lib/kept';

const ICON_BY_TYPE = {
  cash: 'wallet', bank: 'landmark', checking: 'landmark', savings: 'piggy',
  credit: 'creditCard', investment: 'trendingUp', emergency: 'shield',
};

export function accountIcon(type) {
  const key = String(type || '').toLowerCase();
  return ICON_BY_TYPE[key] || 'wallet';
}

async function readAccounts(uid) {
  const [accRes, expRes, incRes, xferRes] = await queryAll([
    supabase.from('accounts').select('*').eq('user_id', uid).order('created_at', { ascending: true }),
    allRows(() => supabase.from('expenses').select('account_id, amount').eq('user_id', uid)),
    allRows(() => supabase.from('incomes').select('account_id, amount').eq('user_id', uid)),
    allRows(() => supabase.from('transfers').select('from_account_id, to_account_id, amount, to_amount').eq('user_id', uid)),
  ]);
  const next = { accounts: accRes.data || [], expenses: expRes.data || [], incomes: incRes.data || [], transfers: xferRes.data || [] };
  cacheSet(uid, 'accounts-raw', next);
  return next;
}

/**
 * Accounts with a running balance in each account's own currency, plus net
 * assets / liabilities / worth converted into the user's display currency.
 * Balances recompute (without refetching) when FX rates or display currency
 * change, so multi-currency totals stay live.
 */
export function useAccounts() {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert } = useFx();
  const [raw, setRaw] = useKept(`${user?.id}:accounts`, null, { onPhone: false }); // { accounts, expenses, incomes, transfers }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const uid = user?.id;
  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      setRaw(await sharedLoad(`${uid}:accounts`, tick, () => readAccounts(uid)));
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, tick, setRaw]);

  // Stale-while-revalidate: hydrate raw data, refresh over it.
  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    cacheGet(user.id, 'accounts-raw').then((cached) => {
      if (active && cached) setRaw(cached, true);
    });
    return () => { active = false; };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const displayCurrency = settings.currency;
  const data = useMemo(() => {
    if (!raw) return null;
    const { list, assets, liabilities, netWorth, multiCurrency } = computeBalances(
      raw.accounts, raw.expenses, raw.incomes, raw.transfers,
      { convert, displayCurrency }
    );
    const accounts = list.map((a) => ({
      id: a.id, name: a.name, type: a.type || 'Account', color: a.color || '200 70% 50%',
      icon: accountIcon(a.type), balance: a.balance, initialBalance: Number(a.initial_balance || 0),
      currency: a.currency, credit: a.credit, isActive: a.isActive,
    }));
    return { accounts, netAssets: assets, netLiabs: liabilities, netWorth, multiCurrency, displayCurrency };
  }, [raw, convert, displayCurrency]);

  return { data, loading, error, reload: load };
}
