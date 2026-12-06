/* Allfold — how long the app may sit before it locks.

   Pure and clock-free: the provider reads the deadline, this names it. The
   choices are the stored values themselves, so a preference written by an older
   build still maps; an unknown one falls back to a minute rather than leaving the
   app open forever. */

export const AUTO_LOCK_CHOICES = [
  'Off',
  'Immediately',
  '30 sec',
  '1 min',
  '5 min',
  '15 min',
] as const;

export type AutoLockChoice = (typeof AUTO_LOCK_CHOICES)[number];

export const LOCK_AFTER_MS: Record<AutoLockChoice, number> = {
  Off: Number.POSITIVE_INFINITY,
  Immediately: 0,
  '30 sec': 30_000,
  '1 min': 60_000,
  '5 min': 300_000,
  '15 min': 900_000,
};

/** Where the choice is stored. One name, read by the settings and by the gate
    that arms the timer — they were two literals once, and the lock silently
    stopped arming when only one of them moved. */
export const AUTO_LOCK_KEY = 'allfold.autoLock.v2';

/** The choice a fresh install starts on. The lock asks the device to confirm
 *  the owner, and that is the user's decision to make, not a default imposed on
 *  them — so the app opens unlocked until they pick a period. */
export const DEFAULT_AUTO_LOCK = 'Off';

/** The stored choice, read through the one migration the values ever needed. */
export function readAutoLockChoice(raw: string | null): string {
  // 'Never' was the old name for Off, and a preference written by that build
  // must not come back as an unknown value the picker cannot show.
  if (raw === 'Never') return 'Off';
  return raw && raw in LOCK_AFTER_MS ? raw : DEFAULT_AUTO_LOCK;
}

/** The idle period for a stored choice. `Immediately` is 0, which means "on
    leaving the app" — arming a zero timer would lock mid-sentence. `Off` is
    infinite and never fires. */
export function lockAfterMs(choice: string): number {
  return LOCK_AFTER_MS[readAutoLockChoice(choice) as AutoLockChoice];
}
