/* Allfold — the app's own PIN, for the people who want a code that is not the
   phone's.

   The phone's credential is the stronger check and stays the default: it is
   hardware-backed, and the key that opens the ledger never leaves the keystore.
   A PIN of the app's own cannot be that — four digits are guessable in a way a
   fingerprint is not — so it is a *gate in front of* the same keystore key,
   never a second encryption layer. Its job is the case the phone cannot serve: a
   shared handset, a phone whose biometrics are someone else's finger, a device
   with no lock screen at all.

   Which is why the record is a verifier and not the PIN: Argon2id over the digits
   with a per-install salt, so the stored file holds nothing that can be read back.
   Verification is constant-time, and the work is deliberately slow enough that
   guessing is not a keyboard-mashing exercise. */

import { argon2, type Argon2Params } from './argon2.ts';
import { randomBytes } from './random.ts';
import { fromBase64, toBase64 } from './vault.ts';

export const PIN_MIN = 4;
/** Four, and only four. A PIN is not a password: the length is fixed so the
    screen, the pad and the record always agree on it. */
export const PIN_MAX = 4;

/** The cost a PIN is derived at — the floor, on purpose.

    Be honest about the arithmetic: four digits is ten thousand possibilities, so
    the record can be brute-forced at *any* cost a phone can afford. Measured, ten
    thousand guesses at 19 MiB x 2 (the RFC's second recommendation) is about six
    hours on one core; at this setting about two minutes. Neither is a defence —
    one is just a defence the owner also pays for, on every save and every unlock.
    What actually protects the ledger is the keystore key the PIN never unlocks,
    plus the record sitting in app-private storage.

    So the cost is the RFC's own minimum (8 KiB, one pass: ~6 ms here, tens of ms
    on a phone) and the derivation runs on the calling thread — `argon2`, not
    `argon2Async`, because at this size handing the thread back between chunks
    costs more than the hashing. Six digits is offered for anyone who wants the
    extra twenty bits; the cost does not change with length, so a longer PIN is
    the only thing that buys anything here. The record stores its own cost, so a
    PIN made at a different setting keeps verifying — and `Security.unlockWithPin`
    rewrites it at this one after a successful unlock, so an older record heals. */
export const PIN_PARAMS: Omit<Argon2Params, 'salt'> = {
  memoryKiB: 8,
  iterations: 1,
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
  const hash = argon2('argon2id', new TextEncoder().encode(pin), { ...cost, salt });
  return { salt: toBase64(salt), hash: toBase64(hash), length: pin.length, params: { ...cost } };
}

export async function verifyPin(record: PinRecord, pin: string): Promise<boolean> {
  if (!/^\d+$/.test(pin)) return false;
  const derived = argon2('argon2id', new TextEncoder().encode(pin), {
    ...record.params,
    salt: fromBase64(record.salt),
  });
  return sameBytes(derived, fromBase64(record.hash));
}
