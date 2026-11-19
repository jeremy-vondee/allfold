/* Allfold — whether the app is unlocked, and the gate that holds the data key.

   The data key lives here, in memory, for as long as the app is unlocked. Locking
   drops it, so the sealed values cannot be read until the passphrase is entered
   again. Nothing else in the app holds the key.

   **`AppProvider` must not mount while locked.** `loadData` treats an absent
   dataset as a first run and *writes the seed back*; mounting it against a
   locked store would either seed demo data over the user's sealed ledger or
   throw on the write. So the tree below is only built once the key is held, and
   that is why this is a gate around the app rather than a flag inside it.

   Auto-lock is enforced here too, because this is the first build in which there
   is anything to lock. It locks on background and after the chosen idle period;
   with no passphrase set there is no key to drop, so both are no-ops and the app
   behaves exactly as it did before. */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';

import { BOOTSTRAP_KEYS, secureStore, type SecureStore } from '../logic/secureStore';
import { DATA_KEY } from '../logic/store';
import { defaultStore } from '../logic/storageRuntime';
import type { KeyValueStore } from '../logic/storage';

/** The values that are sealed. The dataset is the only thing worth sealing today;
    the invoice PDF and CSV are exports, not stored state. */
const SEALED = [DATA_KEY];

/** The auto-lock choices, and what each means in milliseconds. `Never` is a real
    choice the user can make, not a missing value. */
const LOCK_AFTER_MS: Record<string, number> = {
  Immediately: 0,
  '30s': 30_000,
  '1 min': 60_000,
  '5 min': 300_000,
  '15 min': 900_000,
  Never: Number.POSITIVE_INFINITY,
};

export type LockStatus = 'locked' | 'unlocked';

export interface Security {
  status: LockStatus;
  /** Whether a passphrase is set, so the ledger is sealed. Distinct from
      `status`: a device with no passphrase is always `unlocked` and unprotected,
      and the two must not be confused by a screen that says "you are safe". */
  enabled: boolean;
  /** The store to hand to `AppProvider`. Only meaningful once unlocked. */
  store: KeyValueStore;
  /** Create a passphrase and seal what is already stored. */
  setup(passphrase: string): Promise<void>;
  unlock(passphrase: string): Promise<void>;
  lock(): void;
  /** The last unlock failure, so a screen can show why it was refused. */
  error: string | null;
  busy: boolean;
}

const Ctx = createContext<Security | null>(null);
/** The secure store itself, shared with providers that sit above `AppProvider`. */
const SecureStoreCtx = createContext<SecureStore | null>(null);

/** Read the auto-lock preference straight from storage, without depending on the
    app store — this provider sits *above* it and cannot read its settings. */
function readAutoLock(kv: KeyValueStore): number {
  const raw = kv.get('allfold.autoLock') ?? '1 min';
  return LOCK_AFTER_MS[raw] ?? LOCK_AFTER_MS['1 min'];
}

export function SecurityProvider({ children }: { children: React.ReactNode }) {
  const inner = useMemo(() => defaultStore(), []);
  const secure: SecureStore = useMemo(() => secureStore(inner, SEALED), [inner]);

  const [status, setStatus] = useState<LockStatus>(() =>
    secure.hasVault() ? 'locked' : 'unlocked',
  );
  const [enabled, setEnabled] = useState(() => secure.hasVault());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The idle timer is reset by any interaction. A ref holds the deadline so the
  // listeners can be attached once rather than re-bound on every render.
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lock = useCallback(() => {
    if (!secure.hasVault()) return;
    secure.lock();
    setStatus('locked');
    setError(null);
  }, [secure]);

  const armIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    const ms = readAutoLock(inner);
    if (!Number.isFinite(ms)) return;
    if (ms === 0) {
      // "Immediately" means on background, not on every keystroke; arming a
      // zero timer here would lock mid-sentence.
      return;
    }
    idleTimer.current = setTimeout(lock, ms);
  }, [inner, lock]);

  useEffect(() => {
    if (status !== 'unlocked' || !secure.hasVault()) return;
    armIdle();
    const sub = RNAppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        // Leaving the app locks it, whatever the idle period says: a phone put
        // down is exactly when someone else might pick it up.
        secure.flush().then(lock, lock);
      } else if (next === 'active') {
        armIdle();
      }
    });
    return () => {
      sub.remove();
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [status, secure, armIdle, lock]);

  const setup = useCallback(
    async (passphrase: string) => {
      setBusy(true);
      setError(null);
      try {
        await secure.setup(passphrase);
        setEnabled(true);
        setStatus('unlocked');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not set a passphrase.');
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [secure],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      setBusy(true);
      setError(null);
      try {
        await secure.unlock(passphrase);
        setStatus('unlocked');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not unlock.');
      } finally {
        setBusy(false);
      }
    },
    [secure],
  );

  const value = useMemo<Security>(
    () => ({ status, enabled, store: secure.store, setup, unlock, lock, error, busy }),
    [status, enabled, secure, setup, unlock, lock, error, busy],
  );

  return (
    <SecureStoreCtx.Provider value={secure}>
      <Ctx.Provider value={value}>{children}</Ctx.Provider>
    </SecureStoreCtx.Provider>
  );
}

export function useSecurity(): Security {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSecurity must be used inside SecurityProvider');
  return v;
}

/** The one secure store for this launch.

    Two providers sit above `AppProvider` — this one and `ThemeProvider` — and
    both need a store. Each calling `defaultStore()` would open a second backend
    handle and, more importantly, a second `secureStore`, so a theme write would
    go through an instance that holds no data key. Sealing is a property of the
    store, so there is exactly one, created here and shared. */
export function useSecureStore(): SecureStore {
  const v = useContext(SecureStoreCtx);
  if (!v) throw new Error('useSecureStore must be used inside SecurityProvider');
  return v;
}

/** Exported so the settings screen lists exactly the keys that stay readable —
    a test pins that list against the bootstrap set. */
export const READABLE_BEFORE_UNLOCK = BOOTSTRAP_KEYS;
