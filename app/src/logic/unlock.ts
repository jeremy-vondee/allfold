/* Allfold — what the app accepts as proof it is you.

   Two doors, and the user decides which are open:

   - **Biometrics** — the phone's own check, drawn by the OS. It covers a
     fingerprint and a face alike: the phone knows which it has, so the app asks
     once instead of offering a choice between two names for the same thing.
   - **The app's PIN** — four to six digits, for a phone with nothing enrolled or
     for someone who would rather not raise a finger.

   The gate locks only when at least one door is open (`locksWith`). A phone with
   biometrics turned off and no PIN must never show a lock, because there would be
   no way through it — and a setting that can strand the owner is worse than the
   weaker check it was protecting. */

import { readPinRecord } from './pin.ts';

/** Where the biometrics choice is stored, read by the settings switch and by the
    gate that draws the prompt. One name, because the two once drifted apart. */
export const UNLOCK_KEY = 'allfold.unlock.v1';

/** Biometrics are on unless the user turned them off. The older three-way value
    is read into the same flag: only `pin` meant "the app's own PIN instead", and
    anything unrecognised stays permissive rather than locking the owner out. */
export function readBiometrics(raw: string | null): boolean {
  return raw !== 'pin';
}

/** What the lock screen may offer. */
export interface UnlockWays {
  bio: boolean;
  pin: boolean;
}

export function unlockWays(o: { biometrics: boolean; hasPin: boolean }): UnlockWays {
  return { bio: o.biometrics, pin: o.hasPin };
}

/** Whether there is a way in — and therefore whether the app may lock at all. */
export function locksWith(ways: UnlockWays): boolean {
  return ways.bio || ways.pin;
}

/** What the doors would be after a settings patch, read against what is stored.
    `writeSettings` refuses a patch this leaves doorless: a switch that can turn
    biometrics off with no PIN is a switch that can shut the owner out, and a
    screen is not a guard — the rule has to hold for every caller. */
export function doorsAfter(
  patch: { unlock?: string; pin?: string },
  stored: { unlock: string | null; pin: string | null },
): UnlockWays {
  return unlockWays({
    biometrics: readBiometrics(patch.unlock ?? stored.unlock),
    hasPin: readPinRecord(patch.pin ?? stored.pin) !== null,
  });
}
