import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { queryAll, queryOne, mustSucceed } from '../lib/query';
import { useKept } from '../lib/kept';
import { useAuth } from '../contexts/AuthContext';
import { useRefresh, bumpRefresh } from '../contexts/RefreshContext';
import { useSettings } from '../contexts/SettingsContext';
import { useFx } from '../contexts/FxContext';
import { toUsd } from '../lib/fx';
import { round2 } from '../lib/amount';
import { hsl } from '../theme/tokens';
import { toLocalISODate, daysUntil, formatDate } from '../lib/date';
import { billAppliesTo, dueDayIn } from '../lib/billSchedule';

// Bill payments post under one fixed category so bill names never pollute the
// user's category list, budgets, baselines or AI category suggestions.
const BILL_CATEGORY = 'Bills';

// Stored as ready-to-use hsl() strings (valid for Icon/SVG, backgroundColor, Text
// color, and alpha()), so bill screens use b.color directly without wrapping.
const PALETTE = ['168 76% 42%', '38 92% 50%', '262 52% 56%', '200 70% 50%', '158 64% 45%', '350 70% 55%', '45 93% 47%'].map((t) => hsl(t));

/**
 * Bills with an instalment in one month (this month unless told otherwise),
 * with whether each has been paid. `amount` is in the display currency for
 * totals; `nativeAmount` + `currency` are what the bill is really for, and what
 * an edit form must show.
 */
export function useBills(yearArg, monthArg) {
  const { user } = useAuth();
  const { tick } = useRefresh();
  const { settings } = useSettings();
  const { convert, hasRate } = useFx();
  const [data, setData] = useKept(`${user?.id}:bills:${yearArg}:${monthArg}:${settings.currency}`);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const uid = user?.id;

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true); setError(null);
    try {
      const now = new Date();
      const year = yearArg ?? now.getFullYear();
      const month = monthArg ?? now.getMonth();
      const [billRes, statusRes] = await queryAll([
        supabase.from('bills').select('id, name, amount, currency, due_day, is_need, created_at').eq('user_id', uid).eq('is_active', true).order('created_at', { ascending: true }),
        supabase.from('bill_statuses').select('id, bill_id, is_paid, expense_id, paid_amount, paid_date') /* currency-safe: paid_amount is in the bill's currency */.eq('user_id', uid).eq('month', month).eq('year', year),
      ]);
      const status = {};
      (statusRes.data || []).forEach((s) => { status[s.bill_id] = s; });

      const bills = (billRes.data || [])
        .map((b, i) => ({ ...b, color: PALETTE[i % PALETTE.length] }))
        .filter((b) => status[b.id]?.is_paid || billAppliesTo(b, year, month))
        .map((b) => {
          const s = status[b.id];
          const day = dueDayIn(b, year, month);
          const date = toLocalISODate(new Date(year, month, day));
          const currency = b.currency || settings.currency;
          const nativeAmount = Number(b.amount || 0);
          const paid = !!s?.is_paid;
          const daysLeft = daysUntil(date, now);
          return {
            id: b.id, name: b.name, currency, nativeAmount,
            amount: convert(nativeAmount, currency, settings.currency),
            isNeed: !!b.is_need, day, dueDay: Number(b.due_day) || 1, date, daysLeft,
            paid, paidDate: s?.paid_date || null, overdue: !paid && daysLeft < 0, color: b.color,
          };
        })
        .sort((a, b) => a.day - b.day);

      const isCurrent = year === now.getFullYear() && month === now.getMonth();
      setData({
        year, month, isCurrent,
        monthName: formatDate(new Date(year, month, 1), 'monthLong'),
        daysInMonth: new Date(year, month + 1, 0).getDate(),
        today: isCurrent ? now.getDate() : null,
        bills,
        activeCount: (billRes.data || []).length,
      });
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [uid, convert, settings.currency, yearArg, monthArg, setData]);

  useEffect(() => { load(); }, [load, tick]);

  /**
   * Record the payment as a real expense, then mark the instalment paid. Throws
   * when either fails, leaving nothing half done. Resolves to a function that
   * undoes it, or null when it was already paid.
   */
  const markPaid = useCallback(async (bill, accountId) => {
    if (!uid) return null;
    const [year, month] = [Number(bill.date.slice(0, 4)), Number(bill.date.slice(5, 7)) - 1];
    const today = toLocalISODate();
    const existing = await queryOne(supabase.from('bill_statuses').select('id, is_paid')
      .eq('user_id', uid).eq('bill_id', bill.id).eq('month', month).eq('year', year).maybeSingle());
    if (existing?.is_paid) { bumpRefresh(); return null; }

    const accounts = await queryOne(supabase.from('accounts').select('id, currency, type')
      .eq('user_id', uid).eq('is_active', true).order('created_at', { ascending: true })) || [];
    const spending = accounts.find((a) => ['bank', 'cash', 'checking'].includes(String(a.type || '').toLowerCase()));
    const account = accounts.find((a) => a.id === accountId) || spending || accounts[0] || null;

    // An expense is in its account's currency; the bill keeps its own. A $50
    // bill paid from a shilling account posts the shilling equivalent.
    const accountCur = account?.currency || settings.currency;
    const amount = round2(convert(bill.nativeAmount, bill.currency, accountCur));
    const { data: exp } = await mustSucceed(supabase.from('expenses').insert({
      user_id: uid, amount, category: BILL_CATEGORY, account_id: account?.id || null, date: today, note: bill.name,
      amount_usd: toUsd(amount, accountCur, { convert, hasRate }),
    }).select('id').single());

    try {
      await mustSucceed(supabase.from('bill_statuses').upsert(
        { user_id: uid, bill_id: bill.id, month, year, is_paid: true, paid_amount: bill.nativeAmount, paid_date: today, expense_id: exp.id },
        { onConflict: 'user_id,bill_id,month,year' },
      ));
    } catch (e) {
      await supabase.from('expenses').delete().eq('id', exp.id);
      throw e;
    }
    bumpRefresh();
    return () => markUnpaid(uid, bill.id, month, year);
  }, [uid, settings.currency, convert, hasRate]);

  const undoPaid = useCallback((bill) => markUnpaid(uid, bill.id, Number(bill.date.slice(5, 7)) - 1, Number(bill.date.slice(0, 4))), [uid]);

  return { data, loading, error, reload: load, markPaid, undoPaid };
}

/** Mark an instalment unpaid again and remove the expense it recorded. */
async function markUnpaid(uid, billId, month, year) {
  const status = await queryOne(supabase.from('bill_statuses').select('id, expense_id')
    .eq('user_id', uid).eq('bill_id', billId).eq('month', month).eq('year', year).maybeSingle());
  if (!status) return;
  await mustSucceed(supabase.from('bill_statuses').update({ is_paid: false, paid_amount: null, paid_date: null, expense_id: null }).eq('id', status.id));
  if (status.expense_id) await mustSucceed(supabase.from('expenses').delete().eq('id', status.expense_id));
  bumpRefresh();
}
