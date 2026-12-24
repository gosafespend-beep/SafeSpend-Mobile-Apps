import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases from 'react-native-purchases';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import {
  ENTITLEMENT_ID, isRevenueCatReady, isStoreConfigured, hasPremiumEntitlement,
  manageSubscriptionsUrl, STORE_NAME,
} from '../lib/revenuecat';
import { usablePlan } from '../lib/plan';
import { netStatus, plainError } from '../lib/query';
import { track } from '../lib/analytics';

// Android-only: the Play package whose subscription row we deep-link to.
// (iOS manages subs in the Apple Account settings — see manageSubscriptionsUrl.)
const ANDROID_PACKAGE_NAME = 'com.safespend.app';
import { planKind, storeFor, PLAN_NAME } from '../lib/planInfo';

const EntitlementContext = createContext(null);

/** The store's own messages are for developers ("error code 3, billing unavailable"). */
const storeError = (e) => plainError(e?.message ? { message: e.message, code: e.code ?? 'store' } : e, {
  other: `${STORE_NAME} couldn’t do that just now. You haven’t been charged. Please try again.`,
});

/**
 * The single entitlement source of truth for the whole app. Replaces the old
 * per-screen `useSubscription()` fetches (which could disagree — the paywall,
 * the profile badge, and gating each resolved Premium slightly differently).
 *
 * Model: a 7-day store free-trial subscription (Play Billing on Android,
 * StoreKit on iOS). `canWrite` is simply
 * `isPremium` — during the trial RevenueCat reports the entitlement as active,
 * so trialists can write; once the trial lapses (or a non-subscriber signs in)
 * the app is read-only until they subscribe. Reads and export stay free.
 */
export function EntitlementProvider({ children }) {
  const { user } = useAuth();
  const [sub, setSub] = useState(null);                    // Supabase row (web/Paystack)
  const [customerInfo, setCustomerInfo] = useState(null);  // RevenueCat / Play
  const [offerings, setOfferings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unanswered, setUnanswered] = useState(false);     // could not ask, and nothing kept
  const uid = user?.id;
  const forWhom = useRef(uid);
  forWhom.current = uid;
  const askAgain = useRef(false);
  const [paywall, setPaywall] = useState({ open: false, source: null });

  /*
   * REV-1: ask the database for the resolved entitlement rather than reading
   * the Paystack table directly.
   *
   * Mobile already OR'd this with the RevenueCat SDK, so it was not broken the
   * way the web app was -- but it still meant two clients implementing the
   * same rule slightly differently. `my_entitlement()` covers both providers,
   * so a purchase made anywhere is honoured here even before the RC SDK has
   * refreshed (fresh install, offline start, sign-in on a new device).
   */
  const loadSupabase = useCallback(async () => {
    setUnanswered(false);
    askAgain.current = false;
    if (!uid) { setSub(null); return; }
    // Start from the last confirmed answer: a failed check says nothing about
    // whether someone has paid, and must never look like "no".
    const key = `plan:${uid}`;
    const kept = usablePlan(await AsyncStorage.getItem(key).then(JSON.parse).catch(() => null));
    if (forWhom.current !== uid) return;
    setSub(kept);
    if (kept) setLoading(false);
    const { data, error } = await supabase.rpc('my_entitlement').maybeSingle();
    if (forWhom.current !== uid) return;
    if (error) {
      console.warn('[entitlement] resolve failed:', error.message);
      askAgain.current = true;
      setUnanswered(!kept);
      return;
    }
    const plan = data || { is_premium: false };
    setSub(plan);
    AsyncStorage.setItem(key, JSON.stringify({ plan, at: Date.now() })).catch(() => {});
  }, [uid]);

  // Ask again as soon as a connection is back.
  useEffect(() => netStatus.subscribe(() => {
    if (!netStatus.get().offline && askAgain.current) loadSupabase().catch(() => {});
  }), [loadSupabase]);

  const loadRevenueCat = useCallback(async () => {
    if (!isRevenueCatReady()) return;
    // Apart, because without a connection the store still knows what was bought
    // (it keeps a copy) while the prices cannot be read.
    const quietly = (p) => p.catch((e) => { if (__DEV__) console.warn('[entitlement] RC load:', e?.message); });
    await Promise.all([
      quietly(Purchases.getCustomerInfo().then(setCustomerInfo)),
      quietly(Purchases.getOfferings().then(setOfferings)),
    ]);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadSupabase(), loadRevenueCat()]);
    setLoading(false);
  }, [loadSupabase, loadRevenueCat]);

  useEffect(() => { load(); }, [load]);

  // Live store updates (purchase / renewal / expiry) push straight in.
  useEffect(() => {
    if (!isRevenueCatReady()) return;
    const listener = (info) => setCustomerInfo(info);
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => Purchases.removeCustomerInfoUpdateListener(listener);
  }, []);

  const entitlement = customerInfo?.entitlements?.active?.[ENTITLEMENT_ID] || null;

  /*
   * `sub` is now the resolved entitlement from my_entitlement(), which already
   * accounts for both providers. The RevenueCat SDK is still OR'd in because
   * it reflects a purchase on-device immediately, before the webhook has
   * round-tripped -- so the paywall dismisses without waiting on the network.
   */
  const supaActive = sub?.is_premium === true;
  const supaTrialing = sub?.is_trialing === true;
  const rcActive = hasPremiumEntitlement(customerInfo);

  const isPremium = rcActive || supaActive;
  // Could not ask and nothing kept: let them carry on rather than show a paywall
  // to someone who may well have paid. It is asked again once there is a
  // connection, which saving anything needs too.
  const canWrite = isPremium || (unanswered && !loading);
  const rcTrialing = !!entitlement && String(entitlement.periodType).toLowerCase().includes('trial');
  const isTrialing = supaTrialing || rcTrialing;

  const packageFor = useCallback((planType) => {
    const cur = offerings?.current;
    if (!cur) return null;
    if (planType === 'annual') {
      return cur.annual || cur.availablePackages?.find((p) => p.packageType === 'ANNUAL') || null;
    }
    return cur.monthly || cur.availablePackages?.find((p) => p.packageType === 'MONTHLY') || null;
  }, [offerings]);

  const annualProductId = packageFor('annual')?.product?.identifier;
  const monthlyProductId = packageFor('monthly')?.product?.identifier;

  // Trial eligibility: a store account that has already bought (or trialed) the
  // sub can't get the free trial again — don't advertise "7-day free trial" to
  // them. `allPurchasedProductIdentifiers` is RC's durable purchase history.
  const purchased = customerInfo?.allPurchasedProductIdentifiers || [];
  const trialEligible = !purchased.some(
    (id) => id === annualProductId || id === monthlyProductId || String(id).toLowerCase().includes('premium')
  );

  const prices = {
    annual: packageFor('annual')?.product?.priceString || null,
    monthly: packageFor('monthly')?.product?.priceString || null,
  };

  // Can this build actually complete a purchase? Requires both a store key for
  // the platform AND a loaded offering. Showing a Buy button that can only fail
  // is an App Review rejection (3.1.1), so the paywall gates its CTA on this.
  const canPurchase = isStoreConfigured() && !!(packageFor('annual') || packageFor('monthly'));

  const subscribe = useCallback(async (planType) => {
    if (!isRevenueCatReady()) return { ok: false, error: 'In-app purchases are not available yet.' };
    const pkg = packageFor(planType);
    if (!pkg) return { ok: false, error: 'This plan is not available right now.' };
    try {
      const { customerInfo: info } = await Purchases.purchasePackage(pkg);
      setCustomerInfo(info);
      loadSupabase();
      if (hasPremiumEntitlement(info)) return { ok: true };
      // Play "slow" payments (bank/family approval) resolve later via the update
      // listener — treat as pending, not a hard failure.
      return { ok: false, pending: true };
    } catch (e) {
      if (e?.userCancelled) return { ok: false, cancelled: true };
      return { ok: false, error: storeError(e) };
    }
  }, [packageFor, loadSupabase]);

  const restore = useCallback(async () => {
    if (!isRevenueCatReady()) return { ok: false, error: 'In-app purchases are not available yet.' };
    try {
      const info = await Purchases.restorePurchases();
      setCustomerInfo(info);
      return { ok: hasPremiumEntitlement(info) };
    } catch (e) {
      return { ok: false, error: storeError(e) };
    }
  }, []);

  // my_entitlement() returns `period_end` (resolved across providers), not the
  // Paystack-specific `current_period_end` this used to read.
  const currentPeriodEnd = entitlement?.expirationDate || sub?.period_end || null;
  const planType = rcActive
    ? (entitlement?.productIdentifier === annualProductId
        || planKind(entitlement?.productIdentifier) === 'annual' ? 'annual' : 'monthly')
    : planKind(sub?.plan_type); // a store's product id when it was bought on another phone
  // A plan bought on another phone is still the store's to change, even when
  // this phone's store knows nothing about it.
  const store = rcActive ? STORE_NAME : storeFor(sub?.provider, STORE_NAME);
  // The free days that come with a new account are not a subscription, so a plan
  // can be bought before they are over.
  const appTrial = isTrialing && !store;

  const planLabel = !isPremium ? 'Free'
    : isTrialing ? 'Free trial'
    : planType ? `Premium · ${PLAN_NAME[planType].toLowerCase()}` : 'Premium';

  const cancel = useCallback(async () => {
    if (store) {
      // Store-billed subs are cancelled in the storefront, never in-app.
      const url = manageSubscriptionsUrl(entitlement?.productIdentifier, ANDROID_PACKAGE_NAME);
      try { await Linking.openURL(url); return { ok: true, external: true }; }
      catch { return { ok: false, error: `Could not open ${STORE_NAME}.` }; }
    }
    try {
      const { data, error } = await supabase.functions.invoke('paystack-manage', { body: { action: 'cancel' } });
      if (error || data?.error) {
        // supabase-js wraps any non-2xx edge-function response in a generic
        // FunctionsHttpError ("Edge Function returned a non-2xx status code") —
        // the real reason lives in the response body, not error.message.
        let reason = data?.error;
        if (!reason && error?.context?.json) {
          try { reason = (await error.context.json())?.error; } catch { /* body already read or not JSON */ }
        }
        return { ok: false, error: reason || plainError(error) };
      }
      await loadSupabase();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: plainError(e) };
    }
  }, [store, entitlement, loadSupabase]);

  // ── Paywall presentation (works from anywhere, incl. sheets) ──────────────
  const presentPaywall = useCallback((source = 'unknown') => {
    track('paywall_view', { source });
    setPaywall({ open: true, source });
  }, []);
  const dismissPaywall = useCallback(() => setPaywall({ open: false, source: null }), []);

  /** Run `action` if the user can write; otherwise open the paywall. */
  const waiting = useRef(null);
  const requireWrite = useCallback((source, action) => {
    if (canWrite) { action && action(); return true; }
    if (loading) { waiting.current = [source, action]; return false; } // decide once we know
    presentPaywall(source);
    return false;
  }, [canWrite, loading, presentPaywall]);
  useEffect(() => {
    if (!waiting.current || (loading && !canWrite)) return;
    const [source, action] = waiting.current;
    waiting.current = null;
    requireWrite(source, action);
  }, [loading, canWrite, requireWrite]);

  const value = useMemo(() => ({
    loading,
    isPremium,
    isTrialing,
    canWrite,
    status: isPremium ? (isTrialing ? 'trialing' : 'active') : 'free',
    planType,
    planLabel,
    currentPeriodEnd,
    prices,
    trialEligible,
    canPurchase,
    managedByStore: !!store,
    store,
    appTrialEnds: appTrial ? sub?.trial_end || null : null,
    appTrial,
    subscribe,
    cancel,
    restore,
    reload: load,
    presentPaywall,
    dismissPaywall,
    requireWrite,
    paywall,
  }), [loading, isPremium, canWrite, isTrialing, planType, planLabel, currentPeriodEnd, prices, trialEligible, canPurchase, store, appTrial, sub?.trial_end, subscribe, cancel, restore, load, presentPaywall, dismissPaywall, requireWrite, paywall]);

  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export function useEntitlement() {
  const ctx = useContext(EntitlementContext);
  // Fail closed like every sibling context (useAuth/useSettings/useAppLock, etc.)
  // — a consumer mounted outside the provider must error loudly at dev time,
  // not silently grant unlimited premium write access.
  if (ctx === undefined || ctx === null) throw new Error('useEntitlement must be used within an EntitlementProvider');
  return ctx;
}
