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
import { isKnownCurrency } from '../data/currencies';
import { setDefaultShortNumbers } from '../logic/money';
import { ageLabel, isStale, loadRates, memoryCache, seedRates, type Rates } from '../logic/rates';
import type { FinanceData } from '../logic/finance';
import { defaultStore, readBool, readChoice, type KeyValueStore } from '../logic/storage';
import {
  clearData, loadData, saveData, withContext, type LoadedData,
} from '../logic/store';

/** The currencies the demo data actually uses, so the app opens on real figures. */
const DEFAULT_ACTIVE: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'NGN', 'JPY'];

/** The keys persisted between launches. Prefixed so they do not collide with
    anything else on the origin. */
const K = {
  primary: 'allfold.primary',
  display: 'allfold.display',
  active: 'allfold.active',
  onboarded: 'allfold.onboarded',
  shortNumbers: 'allfold.shortNumbers',
  flipHide: 'allfold.flipHide',
} as const;

/** The user's switches, as opposed to their data. */
export interface Settings {
  /** Write large amounts as 24.5m rather than 24,479,442.31. */
  shortNumbers: boolean;
  /** Blur the figures when the phone is face down. Motion sensors, so it is a
      no-op on web until the native build. */
  flipHide: boolean;
}

interface AppState {
  data: FinanceData;
  rates: Rates;
  loadingRates: boolean;
  ratesError: string | null;
  refreshRates: () => void;

  /** True when the store held no data and the seed was used — a fresh install. */
  seeded: boolean;

  /** Add a transaction to an account. `amount` is signed and in the account's
      currency; it is converted to minor units for storage and the account
      balance moves with it. */
  addTransaction: (input: {
    accountId: string;
    date: string;
    amount: number;
    cat: string;
    payee: string;
  }) => void;

  /** Erase all stored data and reload the seed. */
  resetData: () => void;

  /** The currency the user thinks in. Exactly one, always. Wallets and the hero
      total use it. */
  primaryCurrency: CurrencyCode;
  setPrimaryCurrency: (c: CurrencyCode) => void;

  /** The currency the combined estimate is shown in. */
  displayCurrency: CurrencyCode;
  setDisplayCurrency: (c: CurrencyCode) => void;

  /** Currencies the user has added, each with its own ledger. */
  activeCurrencies: CurrencyCode[];
  addCurrency: (c: CurrencyCode) => void;
  removeCurrency: (c: CurrencyCode) => void;

  /** False until the first-run screen is done. The app is not usable before
      then, because every figure needs a primary currency to be shown in. */
  onboarded: boolean;
  /** Finish first run. `others` are the extra ledgers chosen on the second
      page; they replace the demo defaults rather than adding to them, so the
      app opens on exactly what the user asked for. */
  completeOnboarding: (c: CurrencyCode, others?: CurrencyCode[]) => void;

  /** Blurs every figure on screen, for when someone is looking over your shoulder. */
  hidden: boolean;
  toggleHidden: () => void;

  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;

  ratesAge: string;
  ratesAreStale: boolean;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children, store }: { children: React.ReactNode; store?: KeyValueStore }) {
  // The store is injected so a test can drive persistence without a browser.
  const kv = useMemo(() => store ?? defaultStore(), [store]);

  // Load the dataset once, seeding the store on a first run. `seeded` says the
  // store was empty, so a screen can tell "the demo you have not touched" from
  // "data you have entered".
  const initial = useMemo(() => loadData(kv), [kv]);
  const [loaded, setLoaded] = useState<LoadedData>(initial.data);
  const [seeded, setSeeded] = useState(initial.seeded);

  const [rates, setRates] = useState<Rates>(() => seedRates());
  const [loadingRates, setLoadingRates] = useState(true);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const [primaryCurrency, setPrimary] = useState<CurrencyCode>(() =>
    readChoice(kv, K.primary, DEFAULT_ACTIVE, 'GBP'),
  );
  const [displayCurrency, setDisplay] = useState<CurrencyCode>(() =>
    readChoice(kv, K.display, DEFAULT_ACTIVE, 'GBP'),
  );
  const [activeCurrencies, setActive] = useState<CurrencyCode[]>(() => {
    const raw = kv.get(K.active);
    if (!raw) return DEFAULT_ACTIVE;
    const parsed = raw.split(',').filter(isKnownCurrency);
    // Never leave the app with no ledger at all: an empty list is not a state
    // the screens can render, so fall back rather than show a blank app.
    return parsed.length ? parsed : DEFAULT_ACTIVE;
  });
  const [hidden, setHidden] = useState(false);

  const [onboarded, setOnboarded] = useState(() => readBool(kv, K.onboarded, false));

  const [settings, setSettings] = useState<Settings>(() => ({
    shortNumbers: readBool(kv, K.shortNumbers, false),
    flipHide: readBool(kv, K.flipHide, false),
  }));

  // money.ts formats in fifty places that have no access to this context, so
  // the display preference is pushed to it rather than pulled from it.
  //
  // Done during render, not in an effect. An effect runs after the first paint,
  // so the screen that finished onboarding painted once with the *previous*
  // value: choosing "Short" on the last onboarding page left the Wallets hero
  // reading "£31,435.95" until an unrelated re-render picked the setting up.
  // Setting it here is idempotent, so a re-render costs nothing.
  setDefaultShortNumbers(settings.shortNumbers);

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
    () => withContext(loaded, displayCurrency, rates),
    [loaded, displayCurrency, rates],
  );

  // Every setter writes through to the store. Kept as small named functions
  // rather than a generic persist(), so the key each value uses is visible at
  // the point the value changes.
  const setPrimaryCurrency = (c: CurrencyCode) => {
    if (!isKnownCurrency(c)) return;
    setPrimary(c);
    kv.set(K.primary, c);
    // A primary currency that has no ledger would make the Wallets hero empty,
    // so choosing one also makes sure it is active.
    setActive((prev) => {
      if (prev.includes(c)) return prev;
      const next = [...prev, c];
      kv.set(K.active, next.join(','));
      return next;
    });
  };

  const setDisplayCurrency = (c: CurrencyCode) => {
    if (!isKnownCurrency(c)) return;
    setDisplay(c);
    kv.set(K.display, c);
  };

  const value: AppState = {
    data,
    rates,
    loadingRates,
    ratesError,
    refreshRates: () => setNonce((n) => n + 1),

    seeded,

    addTransaction: (input) => {
      setLoaded((prev) => {
        const account = prev.accounts.find((a) => a.id === input.accountId);
        if (!account) return prev;
        // The balance moves with the transaction, so a new expense is reflected
        // in the account straight away rather than only in the ledger.
        const next: LoadedData = {
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.id === input.accountId ? { ...a, balance: a.balance + input.amount } : a,
          ),
          transactions: [
            {
              id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              accountId: input.accountId,
              date: input.date,
              amount: input.amount,
              cat: input.cat,
              payee: input.payee,
            },
            ...prev.transactions,
          ],
        };
        saveData(kv, next);
        return next;
      });
    },

    resetData: () => {
      clearData(kv);
      const fresh = loadData(kv);
      setLoaded(fresh.data);
      setSeeded(true);
    },

    primaryCurrency,
    setPrimaryCurrency,

    displayCurrency,
    setDisplayCurrency,

    activeCurrencies,
    addCurrency: (c) => {
      // Reject a code the app cannot label, rather than storing an amount it can
      // never convert or name.
      if (!isKnownCurrency(c)) return;
      setActive((prev) => {
        if (prev.includes(c)) return prev;
        const next = [...prev, c];
        kv.set(K.active, next.join(','));
        return next;
      });
    },
    removeCurrency: (c) => {
      setActive((prev) => {
        // Removing the last ledger is not allowed, and neither is removing the
        // primary: the app always needs one currency it can lead with.
        if (prev.length <= 1 || c === primaryCurrency) return prev;
        const next = prev.filter((x) => x !== c);
        kv.set(K.active, next.join(','));
        return next;
      });
    },

    onboarded,
    completeOnboarding: (c, others) => {
      if (isKnownCurrency(c)) setPrimaryCurrency(c);
      if (others && others.length) {
        // The user has just told us which currencies they keep, so open on
        // exactly those. The primary is always included — a ledger with no
        // currency to lead with is not a state the Wallets screen can render.
        const next = [...new Set([c, ...others.filter(isKnownCurrency)])];
        setActive(next);
        kv.set(K.active, next.join(','));
      }
      setOnboarded(true);
      kv.set(K.onboarded, '1');
    },

    hidden,
    toggleHidden: () => setHidden((h) => !h),

    settings,
    setSetting: (key, val) => {
      setSettings((prev) => ({ ...prev, [key]: val }));
      kv.set(key === 'shortNumbers' ? K.shortNumbers : K.flipHide, val ? '1' : '0');
    },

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
