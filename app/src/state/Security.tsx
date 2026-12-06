/* Allfold — opening the device key, and locking the app again.

   The ledger is sealed with a key from the platform keystore (Keystore on
   Android, Keychain on iOS), and the app opens it at launch without asking. There
   is no passphrase: the device is what keeps the file shut.

   **`AppProvider` must not mount before the key is open.** `loadData` treats an
   absent dataset as a first run and *writes the seed back*; mounting it against a
   sealed store would seed demo data over the user's ledger. So the tree below is
   only built once the key is held, which is why this is a gate around the app
   rather than a flag inside it.

   **The lock is the device's own.** After the chosen idle period, or when the
   app leaves the foreground, the key is dropped from memory and the decrypted
   ledger with it. Unlocking asks the OS to confirm the owner — a fingerprint,
   face or the device PIN — and only then reads the key back from the keystore.
   The check is a gate in front of the key, not a second encryption key, so it is
   only offered where the device can actually ask (see `ui/biometrics.ts`). */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';

import { AUTO_LOCK_KEY, lockAfterMs } from '../logic/autoLock';
import { logDiagnostic, technicalDetail } from '../logic/diagnostics';
import { secureStore, type SecureStore } from '../logic/secureStore';
import { defaultStore } from '../logic/storageRuntime';
import { deviceKeyVault } from '../logic/deviceKeyRuntime';
import type { KeyValueStore } from '../logic/storage';
import { createPinRecord, PIN_KEY, PIN_PARAMS, readPinRecord, verifyPin } from '../logic/pin';
import { locksWith, readBiometrics, unlockWays, UNLOCK_KEY } from '../logic/unlock';
import {
  NO_ATTEMPTS,
  readAttempts,
  recordFailure,
  type Attempts,
} from '../logic/attempts';
import { confirmDevice } from '../ui/biometrics';

/** The values that are sealed. The dataset is the only stored record worth
    sealing; the invoice PDF and CSV are exports, not stored state. */
const SEALED = ['allfold.data.v1'];

/** Wrong PINs, stored so closing the app does not clear the count. Its own key:
    it is not a setting and not part of the ledger. */
const ATTEMPTS_KEY = 'allfold.attempts.v1';

/** The auto-lock choice, read straight from storage: this provider sits above
    `AppProvider` and cannot read its settings. */


export type GateStatus = 'opening' | 'locked' | 'ready';

export interface Security {
  status: GateStatus;
  /** The store to hand to `AppProvider`. */
  store: KeyValueStore;
  /** Whether the ledger is sealed by this device's keystore. False on the web,
      where a browser has no keystore to put a key in — and where there is
      therefore nothing for a lock to lock. */
  enabled: boolean;
  /** Why the key could not be opened, so the gate can say so rather than look
      like a first run. */
  error: string | null;
  /** Why the last unlock did not go through. */
  unlockError: string | null;
  busy: boolean;
  unlock(): Promise<void>;
  /** Whether the phone's own check — fingerprint or face — is one of the doors.
      The lock screen draws the prompt card for it and the pad for the PIN. */
  biometrics: boolean;
  /** Whether an app PIN exists, so the lock screen knows whether to offer it
      under the prompt. */
  hasPin: boolean;
  /** Check the digits and open. Same contract as `unlock`: the ledger is read
      only when the key is actually in hand. */
  unlockWithPin(pin: string): Promise<boolean>;
  /** How many digits the stored PIN has, so the pad submits on the last one.
      Zero when there is no PIN. */
  pinLength: number;
  /** Wrong PINs so far, and when the pad opens again. A 4-digit PIN is 10,000
      combinations, so the limit is what makes guessing impractical. */
  attempts: Attempts;
  lock(): void;
  /** Called on any interaction, so the idle period is idle time, not time since
      the app opened. */
  bump(): void;
}

const Ctx = createContext<Security | null>(null);

/** The secure store itself, shared with providers that sit above `AppProvider`. */
const SecureStoreCtx = createContext<SecureStore | null>(null);

export function SecurityProvider({ children }: { children: React.ReactNode }) {
  const inner = useMemo(() => defaultStore(), []);
  const secure: SecureStore = useMemo(
    () => secureStore(inner, SEALED, deviceKeyVault),
    [inner],
  );

  // A device with a keystore opens (or creates) its key before anything is read.
  // Everything else — the web, a phone with no keystore — is open already.
  const [status, setStatus] = useState<GateStatus>(() =>
    secure.hasDeviceKey() ? 'opening' : 'ready',
  );
  const [error, setError] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        if (!cancelled) setStatus('ready');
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

  const biometrics = readBiometrics(inner.get(UNLOCK_KEY));

  /* Read from the store, not from this render: a switch changed a moment ago has
     to be honoured even though this provider has not re-rendered since, and the
     guard is the one place where being a render behind would shut the owner out. */
  const canLock = () =>
    locksWith(
      unlockWays({
        biometrics: readBiometrics(inner.get(UNLOCK_KEY)),
        hasPin: readPinRecord(inner.get(PIN_KEY)) !== null,
      }),
    );

  const lock = useCallback(() => {
    // Nothing to lock without a key of its own: on the web the ledger sits in
    // browser storage and there is no key to drop, so a "locked" screen there
    // would be a picture of a lock.
    if (!secure.hasDeviceKey()) return;
    // And nothing to lock with no way in: a lock screen with no door on it would
    // shut the owner out of their own ledger for good.
    if (!canLock()) return;
    secure.lock();
    setUnlockError(null);
    setStatus('locked');
  }, [secure]);

  const [attempts, setAttempts] = useState<Attempts>(() => readAttempts(inner.get(ATTEMPTS_KEY)));

  const clearAttempts = useCallback(() => {
    setAttempts(NO_ATTEMPTS);
    inner.set(ATTEMPTS_KEY, JSON.stringify(NO_ATTEMPTS));
  }, [inner]);

  const noteFailedPin = useCallback(() => {
    setAttempts((prev) => {
      const next = recordFailure(prev, Date.now());
      inner.set(ATTEMPTS_KEY, JSON.stringify(next));
      return next;
    });
  }, [inner]);

  const unlock = useCallback(async () => {
    setBusy(true);
    setUnlockError(null);
    try {
      // The phone's own PIN stays available inside its prompt: a wet finger must
      // not be a lockout, and the OS decides how to present that.
      const passed = await confirmDevice('Unlock Allfold');
      // `null` means this build or this phone cannot ask — the lock is then a
      // privacy screen and the tap is the whole check. `false` means the user
      // cancelled or failed, so the app stays shut.
      if (passed === false) {
        setUnlockError('Not unlocked. Try again when you are ready.');
        return;
      }
      const opened = await secure.openDevice();
      // `loadData` reads an unreadable ledger as a first run and writes the
      // sample over it, so the app may only be built when the key is actually
      // in hand. A `false` here is a keystore that lost the key, which is a
      // failure to report, never a reason to open on demo data.
      if (!opened || !secure.isOpen()) {
        logDiagnostic('security', `unlock: the device key could not be opened (opened=${String(opened)})`);
        setUnlockError('Your data could not be opened on this device.');
        return;
      }
      clearAttempts();
      setStatus('ready');
    } catch (e) {
      logDiagnostic('security', `unlock failed: ${technicalDetail(e)}`);
      setUnlockError(e instanceof Error ? e.message : 'Your data could not be opened.');
    } finally {
      setBusy(false);
    }
  }, [secure, clearAttempts]);

  const [pinTick, setPinTick] = useState(0);
  const pinRecord = useMemo(
    () => readPinRecord(inner.get(PIN_KEY)),
    // `pinTick` re-reads after the record is rewritten at the current cost.
    [inner, status, unlockError, pinTick],
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      if (!pinRecord) return false;
      setBusy(true);
      setUnlockError(null);
      try {
        if (!(await verifyPin(pinRecord, pin))) {
          noteFailedPin();
          setUnlockError('That PIN is not right.');
          return false;
        }
        clearAttempts();
        // A PIN made before the cost was lowered still verifies, but slowly. Now
        // that the digits are known, rewrite it at today's cost so the next
        // unlock is quick too. Best-effort: a failure leaves a record that works.
        if (
          pinRecord.params.memoryKiB !== PIN_PARAMS.memoryKiB ||
          pinRecord.params.iterations !== PIN_PARAMS.iterations
        ) {
          void createPinRecord(pin)
            .then((fresh) => {
              inner.set(PIN_KEY, JSON.stringify(fresh));
              setPinTick((n) => n + 1);
            })
            .catch(() => undefined);
        }
        const opened = await secure.openDevice();
        if (!opened || !secure.isOpen()) {
          logDiagnostic('security', 'unlock: the device key could not be opened (pin path)');
          setUnlockError('Your data could not be opened on this device.');
          return false;
        }
        setStatus('ready');
        return true;
      } catch (e) {
        logDiagnostic('security', `pin unlock failed: ${technicalDetail(e)}`);
        setUnlockError('Your data could not be opened.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [pinRecord, secure, inner, noteFailedPin, clearAttempts],
  );

  /* Off is infinite, so the app neither locks on a timer nor on leaving — that
     is the default, and the user opts in by choosing a period. */
  const armed = () => Number.isFinite(lockAfterMs(inner.get(AUTO_LOCK_KEY) ?? ''));

  const arm = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    const ms = lockAfterMs(inner.get(AUTO_LOCK_KEY) ?? '');
    // `Immediately` is 0 and means "on leaving the app"; a zero timer would lock
    // mid-sentence. Off is infinite, and setTimeout would overflow.
    if (!Number.isFinite(ms) || ms <= 0) return;
    idleTimer.current = setTimeout(lock, ms);
  }, [inner, lock]);

  const bump = useCallback(() => {
    if (status !== 'ready') return;
    arm();
  }, [status, arm]);

  /* Leaving the app locks it whatever the idle period says: a phone put down is
     exactly when someone else might pick it up. Coming back re-arms the clock. */
  useEffect(() => {
    if (status !== 'ready') return;
    arm();
    const sub = RNAppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        // Only when the user has asked for a lock at all: with auto-lock off,
        // putting the phone down must not lock the app.
        if (!armed()) return;
        secure.flush().then(lock, lock);
      } else if (next === 'active') {
        arm();
      }
    });
    return () => {
      sub.remove();
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [status, secure, arm, lock]);

  const value = useMemo<Security>(
    () => ({
      status,
      store: secure.store,
      enabled: secure.hasDeviceKey(),
      error,
      unlockError,
      busy,
      unlock,
      biometrics,
      hasPin: pinRecord !== null,
      unlockWithPin,
      pinLength: pinRecord?.length ?? 0,
      attempts,
      lock,
      bump,
    }),
    [
      status,
      secure,
      error,
      unlockError,
      busy,
      unlock,
      biometrics,
      unlockWithPin,
      pinRecord,
      attempts,
      lock,
      bump,
    ],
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
    go through an instance that holds no key. Sealing is a property of the store,
    so there is exactly one, created here and shared. */
export function useSecureStore(): SecureStore {
  const v = useContext(SecureStoreCtx);
  if (!v) throw new Error('useSecureStore must be used inside SecurityProvider');
  return v;
}
