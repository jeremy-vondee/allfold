/* Allfold — the device's secure random source.

   Hermes has no `crypto` global, so `random.ts`'s WebCrypto path throws on a
   phone. `expo-crypto` asks the OS instead (Android's `SecureRandom`, iOS's
   `SecRandomCopyBytes`), which is the same source of truth WebCrypto would use.
   Metro resolves this file for the native build only. */

import { getRandomBytes } from 'expo-crypto';

export function randomBytes(n: number): Uint8Array {
  return getRandomBytes(n);
}
