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

import { shouldWipe } from '../logic/attempts';
import { BOOTSTRAP_KEYS, secureStore, VAULT_KEY, type SecureStore } from '../logic/secureStore';
import { clearDiagnostics } from '../logic/diagnostics';
import { DATA_KEY, startEmpty } from '../logic/store';
import { defaultStore } from '../logic/storageRuntime';
import { deviceKeyVault } from '../logic/deviceKeyRuntime';
import { SNAPSHOTS_KEY } from '../logic/snapshots';
import { readBool, type KeyValueStore } from '../logic/storage';

/** The values that are sealed. The dataset is the only thing worth sealing today;
    the invoice PDF and CSV are exports, not stored state. */
const SEALED = [DATA_KEY];

/** The switch for erasing the ledger after repeated wrong passphrases. */
const WIPE_KEY = 'allfold.wipeAfterAttempts';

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

export type LockStatus = 'opening' | 'locked' | 'unlocked';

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
  /** Consecutive wrong passphrases since the last success. Reset by an unlock. */
  failures: number;
  /** Whether the user asked for the ledger to be erased after
      `WIPE_AFTER_ATTEMPTS` consecutive wrong guesses. Default off. */
  wipeEnabled: boolean;
  setWipeEnabled(enabled: boolean): void;
  /** Set once a wipe has happened, so the app can say so. The wipe unlocks the
      app, so a message left on `error` would never be seen: `error` is drawn by
      the lock screen, which is exactly the screen that is no longer shown. */
  wiped: boolean;
  dismissWiped(): void;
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
  const secure: SecureStore = useMemo(
    () => secureStore(inner, SEALED, deviceKeyVault),
    [inner],
  );

  const [status, setStatus] = useState<LockStatus>(() => {
    if (secure.hasVault()) return 'locked';
    // A device with a keystore opens (or creates) its key before anything is
    // read. Everything else — the web, a phone with no keystore — is open.
    return secure.hasDeviceKey() ? 'opening' : 'unlocked';
  });
  const [enabled, setEnabled] = useState(() => secure.hasVault());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [wipeEnabled, setWipeEnabledState] = useState(() =>
    readBool(inner, WIPE_KEY, false),
  );
  const [wiped, setWiped] = useState(false);

  // The idle timer is reset by any interaction. A ref holds the deadline so the
  // listeners can be attached once rather than re-bound on every render.
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lock = useCallback(() => {
    if (!secure.hasVault()) return;
    secure.lock();
    setStatus('locked');
    setError(null);
  }, [secure]);

  /** Erase the ledger, the vault record and the decrypted copy in memory. This
      is the point of no return: the data key was never stored, so once the vault
      and the ciphertext are gone nothing can open the ledger.

      The dataset is replaced with a valid **empty** ledger rather than deleted.
      An absent key reads as a first run, so `loadData` would seed the sample and
      the app would come back showing £21,544 of demo money — the opposite of
      what a wipe is for. `startEmpty` is the same operation the "Clear all data"
      row uses, so a wiped app and a cleared app are the same state. */
  const wipe = useCallback(() => {
    // Order matters. The vault goes first, then the key, and only then is the
    // empty ledger written — to the raw backend, in the clear. Writing it
    // *through* the secure store while unlocked sealed it, and removing the
    // vault afterwards left ciphertext nothing could open: `loadData` saw an
    // unreadable blob and seeded the sample, so the app came back with demo
    // money after supposedly erasing it. The device is left with no vault and a
    // valid empty ledger, which is the same state as a fresh install.
    inner.remove(VAULT_KEY);
    secure.lock();
    // The empty ledger is written raw, then re-sealed under a **new** device key:
    // the old key is erased from the keystore, so a wipe leaves nothing behind
    // that could open the previous ciphertext. Written raw first on purpose —
    // writing it *through* the secure store would seal it under the old key,
    // which the very next line throws away, and the app would come back with a
    // ledger nothing could open.
    startEmpty(inner);
    if (secure.hasDeviceKey()) void secure.rekey();
    // The log records what the previous session did, including the failures that
    // led here. An erase that left it behind would keep a trace of the ledger it
    // just destroyed.
    clearDiagnostics();
    // The recorded values describe the ledger that has just been erased; they
    // are per holding, so nothing could ever read them again, and a wipe that
    // left them behind would keep a trace of what the app held.
    inner.remove(SNAPSHOTS_KEY);
    setFailures(0);
    setEnabled(false);
    setStatus('unlocked');
    setError(null);
    setWiped(true);
  }, [secure, inner]);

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
    // Runs whenever anything is sealed — a passphrase *or* the device key — so
    // a save in flight still lands when the app goes to the background. `lock`
    // itself is a no-op without a passphrase, which is right: a device key is
    // not something the user can be asked to re-enter.
    if (status !== 'unlocked' || !secure.isSealing()) return;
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

  /* Open the keystore, or make a key on the first run after this was built.

     This is what makes encryption the default: nothing asks the user, and a
     ledger that was stored in the clear is sealed the first time the app opens
     with a keystore available. A failure is not a reason to show the sample data
     — that would look exactly like "my records are gone" — so it is reported and
     the app stays shut. */
  useEffect(() => {
    if (status !== 'opening') return;
    let cancelled = false;
    (async () => {
      try {
        const opened = await secure.openDevice();
        if (!opened) await secure.enableDevice();
        if (!cancelled) setStatus('unlocked');
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Your data could not be opened on this device.');
        // Stay in `opening`: the gate shows the message and the ledger is never
        // read, so a damaged store cannot be mistaken for a fresh install.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, secure]);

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
        // A correct passphrase clears the run, so a forgetful owner who mistypes
        // now and then never accumulates their way to a wipe.
        setFailures(0);
        setStatus('unlocked');
      } catch (e) {
        const next = failures + 1;
        setFailures(next);
        if (shouldWipe(next, wipeEnabled)) {
          wipe();
          return;
        }
        setError(e instanceof Error ? e.message : 'Could not unlock.');
      } finally {
        setBusy(false);
      }
    },
    [secure, failures, wipeEnabled, wipe],
  );

  const setWipeEnabled = useCallback(
    (on: boolean) => {
      setWipeEnabledState(on);
      inner.set(WIPE_KEY, on ? '1' : '0');
    },
    [inner],
  );

  const value = useMemo<Security>(
    () => ({
      status, enabled, store: secure.store, setup, unlock, lock, error, busy,
      failures, wipeEnabled, setWipeEnabled,
      wiped, dismissWiped: () => setWiped(false),
    }),
    [status, enabled, secure, setup, unlock, lock, error, busy, failures, wipeEnabled, setWipeEnabled, wiped],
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
