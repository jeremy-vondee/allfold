/* Allfold — the app's own PIN, for the people who want a code that is not the
   phone's.

   The phone's credential is the stronger check and stays the default: it is
   hardware-backed, and the key that opens the ledger never leaves the keystore.
   A PIN of the app's own cannot be that — four to six digits are guessable in a
   way a fingerprint is not — so it is a *gate in front of* the same keystore key,
   never a second encryption layer. Its job is the case the phone cannot serve: a
   shared handset, a phone whose biometrics are someone else's finger, a device
   with no lock screen at all.

   Which is why the record is a verifier and not the PIN: Argon2id over the digits
   with a per-install salt, so the stored file holds nothing that can be read back.
   Verification is constant-time, and the work is deliberately slow enough that
   guessing is not a keyboard-mashing exercise. */

import { argon2Async, type Argon2Params } from './argon2.ts';
import { randomBytes } from './random.ts';
import { fromBase64, toBase64 } from './vault.ts';

export const PIN_MIN = 4;
export const PIN_MAX = 6;

/** The cost a PIN is derived at.

    Deliberately far below `DEFAULT_PARAMS` (19 MiB x 2, which measured ~2s on a
    desktop and several seconds on a phone — long enough that "Save PIN" looked
    frozen and unlocking felt broken). This is a 4-6 digit code typed on one
    device, not a password protecting a key that leaves it: the ledger's key is
    still the keystore's, and the PIN only decides who may ask for it. ~0.2s here,
    well under a second on a phone, which is what makes the tap feel answered.
    The record stores its own cost, so a PIN made at a different setting keeps
    verifying. */
export const PIN_PARAMS: Omit<Argon2Params, 'salt'> = {
  memoryKiB: 2048,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
};

/** Where the verifier lives. Its own key, in the store the gate can read before
    the ledger is open — the dataset's key would be a circular dependency. */
export const PIN_KEY = 'allfold.pin.v1';

export interface PinRecord {
  /** Base64, 16 bytes. Not secret; it only has to be unique per install. */
  salt: string;
  /** Base64 Argon2id digest of the digits. */
  hash: string;
  /** How many digits the user chose, so the pad knows when it has enough. */
  length: number;
  params: Omit<Argon2Params, 'salt'>;
}

/** Why a PIN cannot be used, or `null` when it can.

    A code, not a sentence: the screen translates it, because a sentence composed
    here would be English on every phone. A repeated digit is refused because 0000
    and 1111 are the first four guesses anyone makes and the pad gives no other
    defence against a person who has picked the phone up. */
export type PinProblem = 'digits' | 'short' | 'long' | 'repeated';

export function pinProblem(pin: string): PinProblem | null {
  if (!/^\d*$/.test(pin)) return 'digits';
  if (pin.length < PIN_MIN) return 'short';
  if (pin.length > PIN_MAX) return 'long';
  if (/^(\d)\1+$/.test(pin)) return 'repeated';
  return null;
}

/** The stored verifier, or `null` when there is none or it cannot be read.

    A damaged record is treated as no PIN at all: the alternative is an app that
    will not open, and the data behind it is still sealed by the keystore key. */
export function readPinRecord(raw: string | null): PinRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PinRecord>;
    const { salt, hash, length, params } = parsed;
    if (typeof salt !== 'string' || typeof hash !== 'string') return null;
    if (typeof length !== 'number' || length < PIN_MIN || length > PIN_MAX) return null;
    if (!params || typeof params !== 'object') return null;
    const { memoryKiB, iterations, parallelism, hashLength } = params;
    for (const n of [memoryKiB, iterations, parallelism, hashLength]) {
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return null;
    }
    return {
      salt,
      hash,
      length,
      params: { memoryKiB, iterations, parallelism, hashLength } as Omit<Argon2Params, 'salt'>,
    };
  } catch {
    return null;
  }
}

/** Compare two byte strings without stopping at the first difference, so the time
    taken says nothing about how much of the digest matched. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Build the record to store. `cost` is injectable so a test can use cheaper
    parameters still; the app uses `PIN_PARAMS`. */
export async function createPinRecord(
  pin: string,
  cost: Omit<Argon2Params, 'salt'> = PIN_PARAMS,
): Promise<PinRecord> {
  if (pinProblem(pin)) throw new Error('That PIN cannot be used.');
  const salt = randomBytes(16);
  const hash = await argon2Async('argon2id', new TextEncoder().encode(pin), { ...cost, salt });
  return { salt: toBase64(salt), hash: toBase64(hash), length: pin.length, params: { ...cost } };
}

export async function verifyPin(record: PinRecord, pin: string): Promise<boolean> {
  if (!/^\d+$/.test(pin)) return false;
  const derived = await argon2Async('argon2id', new TextEncoder().encode(pin), {
    ...record.params,
    salt: fromBase64(record.salt),
  });
  return sameBytes(derived, fromBase64(record.hash));
}
