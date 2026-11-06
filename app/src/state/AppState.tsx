/* Allfold — app state.

   One store, held in React state and shared through context. The prototype kept
   its state in module-level globals, which is why its logic could not be tested
   without a browser. Here the screens read from the store and the logic takes
   the store's contents as arguments, so the two stay separable.

   Rates load asynchronously and are replaced when the feed answers. Until then
   the seeded rates are used, and they are labelled as an estimate rather than
   presented as live. */

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

import type { CurrencyCode } from '../types';
import { demoData } from '../data/demo';
import { isKnownCurrency } from '../data/currencies';
import { ageLabel, isStale, loadRates, memoryCache, seedRates, type Rates } from '../logic/rates';
import type { FinanceData } from '../logic/finance';

/** Currencies the user has added to their own view. Starts with what the demo
    data actually uses, so the app opens showing something real. */
const DEFAULT_ACTIVE: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'NGN', 'JPY'];

interface AppState {
  data: FinanceData;
  rates: Rates;
  /** True while the first rate fetch is in flight. */
  loadingRates: boolean;
  /** Set when the last refresh failed, so the UI can offer a retry. */
  ratesError: string | null;
  refreshRates: () => void;
  activeCurrencies: CurrencyCode[];
  addCurrency: (c: CurrencyCode) => void;
  removeCurrency: (c: CurrencyCode) => void;
  /** How fresh the rates are, in words, for the UI to show. */
  ratesAge: string;
  ratesAreStale: boolean;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [rates, setRates] = useState<Rates>(() => seedRates());
  const [loadingRates, setLoadingRates] = useState(true);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [active, setActive] = useState<CurrencyCode[]>(DEFAULT_ACTIVE);
  const [nonce, setNonce] = useState(0);

  // The cache lives for the session. Wiring it to device storage is a separate
  // change; the logic already takes the cache as an argument.
  const cache = useMemo(() => memoryCache(null), []);

  useEffect(() => {
    let cancelled = false;
    setLoadingRates(true);
    loadRates(cache)
      .then((r) => {
        if (cancelled) return;
        setRates(r);
        setRatesError(r.source === 'seed' ? 'Could not reach the rate feed' : null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setRatesError(e instanceof Error ? e.message : 'Rate fetch failed');
      })
      .finally(() => {
        if (!cancelled) setLoadingRates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cache, nonce]);

  const data = useMemo(() => demoData('GBP', rates), [rates]);

  const value: AppState = {
    data,
    rates,
    loadingRates,
    ratesError,
    refreshRates: () => setNonce((n) => n + 1),
    activeCurrencies: active,
    addCurrency: (c) => {
      // Reject a code the app cannot label, rather than storing an amount it can
      // never convert or name.
      if (!isKnownCurrency(c)) return;
      setActive((prev) => (prev.includes(c) ? prev : [...prev, c]));
    },
    removeCurrency: (c) => setActive((prev) => prev.filter((x) => x !== c)),
    ratesAge: ageLabel(rates),
    ratesAreStale: isStale(rates),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}
