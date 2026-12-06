/* Allfold — how long the app may sit before it locks.

   Pure and clock-free: the provider reads the deadline, this names it. The
   choices are the stored values themselves, so a preference written by an older
   build still maps; an unknown one falls back to a minute rather than leaving the
   app open forever. */

export const AUTO_LOCK_CHOICES = [
  'Immediately',
  '30 sec',
  '1 min',
  '5 min',
  '15 min',
  'Never',
] as const;

export type AutoLockChoice = (typeof AUTO_LOCK_CHOICES)[number];

export const LOCK_AFTER_MS: Record<AutoLockChoice, number> = {
  Immediately: 0,
  '30 sec': 30_000,
  '1 min': 60_000,
  '5 min': 300_000,
  '15 min': 900_000,
  Never: Number.POSITIVE_INFINITY,
};

/** The idle period for a stored choice. `Immediately` is 0, which means "on
    leaving the app" — arming a zero timer would lock mid-sentence. */
export function lockAfterMs(choice: string): number {
  return LOCK_AFTER_MS[choice as AutoLockChoice] ?? LOCK_AFTER_MS['1 min'];
}
