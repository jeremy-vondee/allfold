/* Allfold — app state.

   The prototype kept its state in module-level globals (S in state.js), which is
   why its logic could not run outside a browser. Here the same state lives in
   React, and the logic still takes its data as arguments — so the two stay
   separable and testable.

   The shape mirrors the prototype's state deliberately: primaryCurrency, the
   list of active currencies, the display currency, hidden figures, and the
   theme. Same names where they exist, so the two are easy to compare. */

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

import type { CurrencyCode } from '../types';
import { demoData } from '../data/demo';
import { isKnownCurrency } from '../data/currencies';
import { ageLabel, isStale, loadRates, memoryCache, seedRates, type Rates } from '../logic/rates';
import type { FinanceData } from '../logic/finance';

/** The currencies the demo data actually uses, so the app opens on real figures. */
const DEFAULT_ACTIVE: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'NGN', 'JPY'];

interface AppState {
  data: FinanceData;
  rates: Rates;
  loadingRates: boolean;
  ratesError: string | null;
  refreshRates: () => void;

  /** The currency the user thinks in. Wallets and the hero total use it. */
  primaryCurrency: CurrencyCode;
  setPrimaryCurrency: (c: CurrencyCode) => void;

  /** The currency the combined estimate is shown in. */
  displayCurrency: CurrencyCode;
  setDisplayCurrency: (c: CurrencyCode) => void;

  /** Currencies the user has added, each with its own ledger. */
  activeCurrencies: CurrencyCode[];
  addCurrency: (c: CurrencyCode) => void;
  removeCurrency: (c: CurrencyCode) => void;

  /** Blurs every figure on screen, for when someone is looking over your shoulder. */
  hidden: boolean;
  toggleHidden: () => void;

  ratesAge: string;
  ratesAreStale: boolean;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [rates, setRates] = useState<Rates>(() => seedRates());
  const [loadingRates, setLoadingRates] = useState(true);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const [primaryCurrency, setPrimaryCurrency] = useState<CurrencyCode>('GBP');
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('GBP');
  const [activeCurrencies, setActiveCurrencies] = useState<CurrencyCode[]>(DEFAULT_ACTIVE);
  const [hidden, setHidden] = useState(false);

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

  const data = useMemo(
    () => demoData(displayCurrency, rates),
    [displayCurrency, rates],
  );

  const value: AppState = {
    data,
    rates,
    loadingRates,
    ratesError,
    refreshRates: () => setNonce((n) => n + 1),

    primaryCurrency,
    setPrimaryCurrency,
    displayCurrency,
    setDisplayCurrency,

    activeCurrencies,
    addCurrency: (c) => {
      // Reject a code the app cannot label, rather than storing an amount it can
      // never convert or name.
      if (!isKnownCurrency(c)) return;
      setActiveCurrencies((prev) => (prev.includes(c) ? prev : [...prev, c]));
    },
    removeCurrency: (c) => setActiveCurrencies((prev) => prev.filter((x) => x !== c)),

    hidden,
    toggleHidden: () => setHidden((h) => !h),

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
