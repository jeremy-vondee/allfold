/* Allfold — what the app accepts as proof it is you.

   The check is the phone's own. Allfold asks the device to confirm its owner and
   the OS draws the prompt, so there is no passcode of the app's own to forget,
   leak or brute-force — and no second secret sitting next to the ledger it
   protects. What the app does decide is whether the phone's PIN may stand in when
   the fingerprint or the face does not pass. That is the whole choice, and it is
   a real one: allowing the PIN is what makes the lock work on a phone with no
   biometrics enrolled, and refusing it is what makes the prompt strictly
   biometric. */

export const UNLOCK_METHODS = ['either', 'biometric', 'pin'] as const;

export type UnlockMethod = (typeof UNLOCK_METHODS)[number];

/** Where the choice is stored, read by the settings row and by the gate that
    draws the prompt. One name, because the two once drifted apart. */
export const UNLOCK_KEY = 'allfold.unlock.v1';

/** Both are accepted, because a phone with only a PIN is a phone somebody has to
    be able to open. Choosing the stricter one is a deliberate act. */
export const DEFAULT_UNLOCK: UnlockMethod = 'either';

export function readUnlockMethod(raw: string | null): UnlockMethod {
  if (raw === 'biometric') return 'biometric';
  if (raw === 'pin') return 'pin';
  return DEFAULT_UNLOCK;
}

/** Whether the phone's PIN may stand in for a fingerprint or face. */
export function allowsDevicePin(method: string | null): boolean {
  return readUnlockMethod(method) === 'either';
}

/** Whether the app asks for its own PIN instead of the phone's credential. */
export function wantsAppPin(method: string | null): boolean {
  return readUnlockMethod(method) === 'pin';
}
