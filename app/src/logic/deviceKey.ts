/* Allfold — the key the app seals its own data with, with no passphrase.

   Encryption used to exist only if the user set a passphrase, which means most
   installs stored the ledger in the clear. This is the fix: a 32-byte key made on
   first launch and kept in the **operating system's keystore** (Android Keystore
   / iOS Keychain, via `expo-secure-store`), so the value on disk is sealed
   without anyone having to choose, remember or type anything.

   What it protects and what it does not, stated plainly because the difference
   matters. It protects the *file*: a backup pulled off the device, a rooted
   phone's storage, a database copied out of a debug build — none of it opens
   without the keystore entry, and that entry is hardware-backed and not
   extractable. It does **not** protect the running app from someone holding the
   unlocked phone: the key is available to the app at launch, so the lock screen
   is a door, not a vault. A passphrase (`vault.ts`) remains the answer when the
   user wants a secret only they know, and it is offered beside this, not instead.

   The key is text (base64) at this seam because that is what both keystores
   store; the bytes are decoded once, at unlock, and never written anywhere. */

import { fromBase64, toBase64 } from './vault.ts';
import { randomBytes } from './random.ts';

/** How long the key is. 256 bits, matching AES-256-GCM. */
export const DEVICE_KEY_BYTES = 32;

/** Where the keystore entry lives. Not in the app's `KeyValueStore`: the whole
    point is that it is not in the file with the ciphertext. */
export const DEVICE_KEY_NAME = 'allfold.deviceKey.v1';

/** The platform's keystore, behind a seam so the logic can be tested against a
    fake exactly as `ratesDb` and `storageDb` are. All three are asynchronous:
    every keystore is. */
export interface DeviceKeyVault {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
  erase(): Promise<void>;
}

/** A fresh key. */
export function newDeviceKey(): Uint8Array {
  return randomBytes(DEVICE_KEY_BYTES);
}

/** The text form of a key, for the keystore. */
export function formatDeviceKey(key: Uint8Array): string {
  if (key.length !== DEVICE_KEY_BYTES) throw new Error('That is not a key this app can use.');
  return toBase64(key);
}

/** The bytes of a stored key, or `null` if it is missing or the wrong length.

    A short or corrupt entry is treated as **no key**, never as a usable one: a
    truncated key would fail every decrypt, and pretending otherwise would turn a
    keystore problem into an unreadable ledger with a confusing error. */
export function parseDeviceKey(text: string | null): Uint8Array | null {
  if (!text) return null;
  try {
    const bytes = fromBase64(text);
    return bytes.length === DEVICE_KEY_BYTES ? bytes : null;
  } catch {
    return null;
  }
}
