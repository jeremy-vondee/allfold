/* Allfold — the platform's secure random source.

   One implementation for every platform. The web and Node have
   `crypto.getRandomValues`; Hermes has no `crypto` global, so the device build
   installs the OS CSPRNG as that global before the app loads
   (`src/polyfills.native.ts`, from `expo-crypto`). This file therefore needs no
   platform twin — and a twin would be a trap anyway: an import written with an
   explicit `.ts` pins Metro to this file, so a `.native.ts` beside it would
   never run. That is exactly how a phone came to say it could not encrypt.

   Never `Math.random`: a predictable nonce breaks AES-GCM completely, and a
   predictable data key is no key at all. */

export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.getRandomValues) {
    throw new Error('This device cannot make secure random numbers, so your data cannot be encrypted.');
  }
  c.getRandomValues(out);
  return out;
}
