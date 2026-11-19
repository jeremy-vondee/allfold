/* Allfold — BLAKE2b, in plain TypeScript.

   Here for one reason: Argon2id is built on BLAKE2b with a *variable* output
   length (the H' function produces up to 1 KiB at a time), and the platform
   hash (`crypto.subtle.digest`) only offers fixed-length SHA-2. So the KDF in
   `argon2.ts` cannot be written on the platform primitives alone, and a KDF
   hand-rolled on top of a hash that is not the specified one would be wrong in
   a way no test of the *envelope* would catch.

   This is RFC 7693, unkeyed and keyed, any output length 1..64. The 64-bit
   words are BigInt: correct and readable, and slow. Argon2 spends its time in
   its own compression function rather than here, so this is not the hot path.

   Correctness is not asserted — `tests/argon2.test.mjs` checks this against
   Node's own `crypto.createHash('blake2b512')` on random inputs, and the KDF
   built on it is checked against Node's native Argon2id. */

const IV: readonly bigint[] = [
  0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
];

const SIGMA: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];

const MASK = (1n << 64n) - 1n;
const BLOCK = 128;

function rotr(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK;
}

function readWord(b: Uint8Array, off: number): bigint {
  let w = 0n;
  for (let i = 7; i >= 0; i--) w = (w << 8n) | BigInt(b[off + i]);
  return w;
}

function writeWord(b: Uint8Array, off: number, w: bigint): void {
  let v = w;
  for (let i = 0; i < 8; i++) {
    b[off + i] = Number(v & 0xffn);
    v >>= 8n;
  }
}

function mix(
  v: bigint[], a: number, b: number, c: number, d: number, x: bigint, y: bigint,
): void {
  v[a] = (v[a] + v[b] + x) & MASK;
  v[d] = rotr(v[d] ^ v[a], 32n);
  v[c] = (v[c] + v[d]) & MASK;
  v[b] = rotr(v[b] ^ v[c], 24n);
  v[a] = (v[a] + v[b] + y) & MASK;
  v[d] = rotr(v[d] ^ v[a], 16n);
  v[c] = (v[c] + v[d]) & MASK;
  v[b] = rotr(v[b] ^ v[c], 63n);
}

/** Compress one 128-byte block into `h`. `counter` is the byte count so far and
    `last` marks the final block — both feed the tweak, which is what makes
    BLAKE2b prefix-free. */
function compress(h: bigint[], block: Uint8Array, counter: bigint, last: boolean): void {
  const m: bigint[] = [];
  for (let i = 0; i < 16; i++) m.push(readWord(block, i * 8));

  const v = [...h, ...IV];
  v[12] ^= counter & MASK;
  v[13] ^= (counter >> 64n) & MASK;
  if (last) v[14] ^= MASK;

  for (let r = 0; r < 12; r++) {
    const s = SIGMA[r % 10];
    mix(v, 0, 4, 8, 12, m[s[0]], m[s[1]]);
    mix(v, 1, 5, 9, 13, m[s[2]], m[s[3]]);
    mix(v, 2, 6, 10, 14, m[s[4]], m[s[5]]);
    mix(v, 3, 7, 11, 15, m[s[6]], m[s[7]]);
    mix(v, 0, 5, 10, 15, m[s[8]], m[s[9]]);
    mix(v, 1, 6, 11, 12, m[s[10]], m[s[11]]);
    mix(v, 2, 7, 8, 13, m[s[12]], m[s[13]]);
    mix(v, 3, 4, 9, 14, m[s[14]], m[s[15]]);
  }

  for (let i = 0; i < 8; i++) h[i] ^= v[i] ^ v[i + 8];
}

/** BLAKE2b of `input`, `outLen` bytes (1..64). A key of 1..64 bytes is the
    keyed variant Argon2 uses for its keyed mode; omit it for the plain hash. */
export function blake2b(input: Uint8Array, outLen = 64, key?: Uint8Array): Uint8Array {
  if (outLen < 1 || outLen > 64) throw new Error(`blake2b: outLen ${outLen} out of range`);
  const keyLen = key ? key.length : 0;
  if (keyLen > 64) throw new Error('blake2b: key longer than 64 bytes');

  // The parameter block: digest length, key length, fanout 1, depth 1.
  const h = [...IV];
  h[0] ^= 0x01010000n ^ (BigInt(keyLen) << 8n) ^ BigInt(outLen);

  // A keyed hash pads the key to one full block and hashes it first.
  let buf = key ? new Uint8Array(BLOCK + input.length) : input;
  if (key) buf.set(key, 0), buf.set(input, BLOCK);

  // Every block but the last is compressed as "not last"; the final block is
  // compressed with the last flag set, so an exact multiple of the block size
  // still gets an empty tail block.
  let counter = 0n;
  let off = 0;
  while (buf.length - off > BLOCK) {
    compress(h, buf.subarray(off, off + BLOCK), counter + BigInt(BLOCK), false);
    counter += BigInt(BLOCK);
    off += BLOCK;
  }
  const tail = new Uint8Array(BLOCK);
  tail.set(buf.subarray(off));
  compress(h, tail, counter + BigInt(buf.length - off), true);

  const out = new Uint8Array(64);
  for (let i = 0; i < 8; i++) writeWord(out, i * 8, h[i]);
  return out.slice(0, outLen);
}

/** BLAKE2b with 64-bit output, the common case. */
export function blake2b512(input: Uint8Array): Uint8Array {
  return blake2b(input, 64);
}
