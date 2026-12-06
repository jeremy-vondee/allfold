/* Allfold — how many PIN guesses the app allows, and what a wrong one costs.

   A 4-digit PIN is 10,000 combinations, and deriving one is fast on purpose (see
   `pin.ts`: a phone cannot afford a slow hash at that length). Without a limit,
   ten thousand tries is a scripted afternoon, so the limit is what stands in for
   the cost the hash cannot carry.

   Five wrong PINs are free — people mistype. The fifth starts a wait, and every
   wrong PIN after it doubles the wait, so the arithmetic turns 10,000 tries into
   weeks. The count is **stored**, because a limit a restart clears is not a
   limit: closing the app is the first thing an attacker tries.

   Clock-free: `now` is passed in, so the rule is tested without waiting. */

/** Wrong PINs allowed before the first wait. */
export const ATTEMPT_LIMIT = 5;

/** The first wait, and the ceiling the doubling stops at. */
export const BASE_WAIT_MS = 30_000;
export const MAX_WAIT_MS = 60 * 60_000;

export interface Attempts {
  /** Wrong PINs since the last success. */
  failures: number;
  /** When the pad opens again, in epoch milliseconds. 0 when it is open now. */
  until: number;
}

export const NO_ATTEMPTS: Attempts = { failures: 0, until: 0 };

/** The wait a given number of failures earns. Zero while under the limit. */
export function waitAfter(failures: number): number {
  if (failures < ATTEMPT_LIMIT) return 0;
  const step = failures - ATTEMPT_LIMIT;
  return Math.min(MAX_WAIT_MS, BASE_WAIT_MS * 2 ** step);
}

/** A stored record, or a clean one. A blob that will not parse is treated as no
    failures at all: losing the count beats refusing a correct PIN for ever. */
export function readAttempts(raw: string | null): Attempts {
  if (!raw) return NO_ATTEMPTS;
  try {
    const v = JSON.parse(raw) as Partial<Attempts>;
    const failures = typeof v.failures === 'number' && v.failures > 0 ? Math.floor(v.failures) : 0;
    const until = typeof v.until === 'number' && Number.isFinite(v.until) ? v.until : 0;
    return { failures, until: failures > 0 ? until : 0 };
  } catch {
    return NO_ATTEMPTS;
  }
}

export function recordFailure(prev: Attempts, now: number): Attempts {
  const failures = prev.failures + 1;
  const wait = waitAfter(failures);
  return { failures, until: wait > 0 ? now + wait : 0 };
}

/** How long the pad stays shut. Never negative, and 0 once the wait is over. */
export function waitLeft(a: Attempts, now: number): number {
  return Math.max(0, a.until - now);
}

/** What is left, in the unit a person reads: seconds under a minute, else
    rounded-up minutes. The screen picks the string; this picks the number. */
export function waitLabel(ms: number): { n: number; unit: 's' | 'm' } {
  if (ms < 60_000) return { n: Math.max(1, Math.ceil(ms / 1000)), unit: 's' };
  return { n: Math.ceil(ms / 60_000), unit: 'm' };
}
