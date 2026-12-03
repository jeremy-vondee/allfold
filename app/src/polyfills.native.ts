/* Allfold — `crypto.getRandomValues` on a device.

   Hermes has no `crypto` global at all, so `logic/random.ts` threw on a phone
   and the app told the user their data could not be encrypted — while the
   cipher that needed those bytes (the pure-JS AES-GCM fallback in `vault.ts`)
   was there and working. `expo-crypto` asks the OS CSPRNG (Android's
   `SecureRandom`, iOS's `SecRandomCopyBytes`), which is the same source WebCrypto
   uses, so installing it as the global makes one implementation correct
   everywhere: the web keeps WebCrypto, the device gets the OS.

   A `random.native.ts` split existed for this and never ran: `vault.ts` imports
   `'./random.ts'` with the extension, which pins Metro to the web file. The
   polyfill is the fix that does not depend on how a module is imported.

   Chunked because expo-crypto refuses a single request over 1024 bytes. */

import { getRandomBytes } from 'expo-crypto';

const CHUNK = 1024;

function fill<T extends ArrayBufferView>(view: T): T {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  for (let at = 0; at < bytes.length; at += CHUNK) {
    bytes.set(getRandomBytes(Math.min(CHUNK, bytes.length - at)), at);
  }
  return view;
}

const g = globalThis as unknown as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (!g.crypto.getRandomValues) g.crypto.getRandomValues = fill;
