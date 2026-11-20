/* Allfold — how many wrong passphrases it takes to destroy the ledger.

    A wipe is the most destructive thing the app can do, so the rule is here
    rather than in the lock screen: a screen is not a guard, and the number has
    to be the same one Settings describes.

    **Default off, and it stays off unless the user turns it on.** The setting is
    the user's own choice, so `shouldWipe` reads it rather than assuming. A
    device with the setting off never wipes however many guesses arrive — the
    app refuses the passphrase and says so, which is the honest failure.

    The count is of *consecutive* failures: a correct passphrase clears it, so
    someone who mistypes once a day never accumulates their way to a wipe. Only
    an unbroken run of wrong guesses counts, which is what an attacker making
    guesses looks like and what a forgetful owner does not. */

/** How many consecutive wrong passphrases trigger the wipe. Named once, so the
    Settings copy and the guard cannot disagree. */
export const WIPE_AFTER_ATTEMPTS = 10;

/** Whether the app should destroy the sealed ledger, given how many guesses have
    failed in a row and whether the user asked for this. */
export function shouldWipe(failures: number, wipeEnabled: boolean): boolean {
  if (!wipeEnabled) return false;
  return failures >= WIPE_AFTER_ATTEMPTS;
}

/** What the lock screen says under the field, so a user is warned before the
    last guess rather than after it. `null` means say nothing — the setting is
    off, or no guess has failed yet. */
export function attemptsWarning(failures: number, wipeEnabled: boolean): string | null {
  if (!wipeEnabled || failures <= 0) return null;
  const left = WIPE_AFTER_ATTEMPTS - failures;
  if (left <= 0) return 'That was the last attempt. The ledger has been erased.';
  return `${left} ${left === 1 ? 'attempt' : 'attempts'} left before the ledger is erased.`;
}
