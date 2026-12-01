/* Allfold — the platform's secure random source.

   Split in two because the two platforms disagree about where it lives. The web
   and Node have `crypto.getRandomValues`; Hermes has no `crypto` global at all,
   so a device asks `expo-crypto` for the same bytes from the OS CSPRNG. Metro
   picks `random.native.ts` for the device build; tests and the web build use
   this file.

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
