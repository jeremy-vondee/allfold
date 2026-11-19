/* Allfold — Argon2id, in plain TypeScript.

   Why this exists at all: the locked decision is "Argon2id + AES-GCM", and the
   app is a PWA. WebCrypto has AES-GCM and PBKDF2 but **not Argon2**, and a
   password-based KDF is exactly the thing you must not invent a substitute for
   — swapping Argon2id for PBKDF2 would quietly weaken every vault, and the
   envelope stores `kdf: 'argon2id'`, so the name would then be a lie. Node has
   Argon2 built in, so it is available on the server and in tests, but not in
   the browser the app actually ships to.

   So this is RFC 9106 Argon2id, pure and dependency-free. It is checked against
   Node's own `crypto.argon2` (and therefore against the reference
   implementation) on every parameter set the app uses — see
   `tests/argon2.test.mjs`. A KDF is the one place where "looks right" is worth
   nothing and only byte equality counts.

   Deliberately **not** implemented: the secret key and associated-data inputs
   (unused by the app; the spec allows omitting them), and multi-threading (the
   lanes are computed sequentially — the output is identical, only slower). The
   version is fixed at 0x13 (the current one). */

import { blake2b } from './blake2b.ts';

export type Argon2Type = 'argon2id' | 'argon2i' | 'argon2d';

/** The cost parameters. These are stored in the vault envelope, so a change
    here does not orphan existing vaults — the stored params drive the derive. */
export interface Argon2Params {
  /** Memory in KiB. RFC 9106 recommends 47104 (46 MiB) for a first-class
      setting; 19456 (19 MiB) is the second recommended option. */
  memoryKiB: number;
  /** Passes over memory. */
  iterations: number;
  /** Parallelism (lanes). Affects the derived key, so it is stored. */
  parallelism: number;
  /** Output length in bytes. 32 for an AES-256 key. */
  hashLength: number;
  /** Optional domain separation. Not secret. */
  salt: Uint8Array;
}

/** 19 MiB / 2 passes / 1 lane — the second of RFC 9106's two recommended
    settings, and the one that is tolerable in a browser tab. 46 MiB is the
    stronger option; see `STRONG_PARAMS`. */
export const DEFAULT_PARAMS: Omit<Argon2Params, 'salt'> = {
  memoryKiB: 19456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
};

/** RFC 9106's first recommended setting, for a device that can afford it. */
export const STRONG_PARAMS: Omit<Argon2Params, 'salt'> = {
  memoryKiB: 47104,
  iterations: 1,
  parallelism: 1,
  hashLength: 32,
};

const SYNC_POINTS = 4;
const BLOCK_WORDS = 128; // 1 KiB blocks, as 128 64-bit words
const BLOCK_BYTES = 1024;
const VERSION = 0x13;

const TYPE_INDEX: Record<Argon2Type, number> = { argon2d: 0, argon2i: 1, argon2id: 2 };

const MASK64 = (1n << 64n) - 1n;
const MASK32 = 0xffffffffn;

/** The H' variable-length hash from RFC 9106 §3.3: BLAKE2b stretched to any
    length by hashing a 32-bit length prefix and the running output. */
function hPrime(input: Uint8Array, outLen: number): Uint8Array {
  const lenLe = new Uint8Array(4);
  new DataView(lenLe.buffer).setUint32(0, outLen, true);

  if (outLen <= 64) {
    const buf = new Uint8Array(4 + input.length);
    buf.set(lenLe, 0);
    buf.set(input, 4);
    return blake2b(buf, outLen);
  }

  const out = new Uint8Array(outLen);
  const first = new Uint8Array(4 + input.length);
  first.set(lenLe, 0);
  first.set(input, 4);

  let v = blake2b(first, 64);
  out.set(v.subarray(0, 32), 0);
  let pos = 32;
  while (outLen - pos > 64) {
    v = blake2b(v, 64);
    out.set(v.subarray(0, 32), pos);
    pos += 32;
  }
  v = blake2b(v, outLen - pos);
  out.set(v, pos);
  return out;
}

/** Read/write a 1024-byte block as 128 little-endian 64-bit words. Kept as
    BigInt throughout: the multiply in G is mod 2^64, and JS numbers lose
    precision above 2^53. */
function blockFromBytes(b: Uint8Array, off: number): bigint[] {
  const words: bigint[] = new Array(BLOCK_WORDS);
  for (let i = 0; i < BLOCK_WORDS; i++) {
    let w = 0n;
    const base = off + i * 8;
    for (let j = 7; j >= 0; j--) w = (w << 8n) | BigInt(b[base + j]);
    words[i] = w;
  }
  return words;
}

function blockToBytes(words: bigint[]): Uint8Array {
  const b = new Uint8Array(BLOCK_BYTES);
  for (let i = 0; i < BLOCK_WORDS; i++) {
    let w = words[i];
    for (let j = 0; j < 8; j++) {
      b[i * 8 + j] = Number(w & 0xffn);
      w >>= 8n;
    }
  }
  return b;
}

/** The BLAKE2b-based mixing primitive (RFC 9106 §3.5, `fBlaMka`): add, plus
    twice the product of the low 32 bits of each operand. */
function g(x: bigint, y: bigint): bigint {
  const xy = (x & MASK32) * (y & MASK32);
  return (x + y + 2n * xy) & MASK64;
}

function rotr64(v: bigint, n: bigint): bigint {
  return ((v >> n) | (v << (64n - n))) & MASK64;
}

/** One GB round over the 16 words at the given indices, in the reference
    implementation's pattern (RFC 9106 §3.6): four diagonal G calls, then four
    anti-diagonal ones. */
function gb(v: bigint[], idx: readonly number[]): void {
  const g4 = (a: number, b: number, c: number, d: number) => {
    v[a] = g(v[a], v[b]); v[d] = rotr64(v[d] ^ v[a], 32n);
    v[c] = g(v[c], v[d]); v[b] = rotr64(v[b] ^ v[c], 24n);
    v[a] = g(v[a], v[b]); v[d] = rotr64(v[d] ^ v[a], 16n);
    v[c] = g(v[c], v[d]); v[b] = rotr64(v[b] ^ v[c], 63n);
  };
  g4(idx[0], idx[4], idx[8], idx[12]);
  g4(idx[1], idx[5], idx[9], idx[13]);
  g4(idx[2], idx[6], idx[10], idx[14]);
  g4(idx[3], idx[7], idx[11], idx[15]);
  g4(idx[0], idx[5], idx[10], idx[15]);
  g4(idx[1], idx[6], idx[11], idx[12]);
  g4(idx[2], idx[7], idx[8], idx[13]);
  g4(idx[3], idx[4], idx[9], idx[14]);
}

/** The permutation P: sixteen GB rounds, first over the eight "columns" of 16
    consecutive words, then over the eight strided "rows" (RFC 9106 §3.6). */
function permute(v: bigint[]): void {
  for (let i = 0; i < 8; i++) {
    const o = i * 16;
    gb(v, [o + 0, o + 1, o + 2, o + 3, o + 4, o + 5, o + 6, o + 7,
           o + 8, o + 9, o + 10, o + 11, o + 12, o + 13, o + 14, o + 15]);
  }
  for (let i = 0; i < 8; i++) {
    const o = i * 2;
    gb(v, [o + 0, o + 1, o + 16, o + 17, o + 32, o + 33, o + 48, o + 49,
           o + 64, o + 65, o + 80, o + 81, o + 96, o + 97, o + 112, o + 113]);
  }
}

/** The compression function G(X, Y) (RFC 9106 §3.5): R = X xor Y, permute R
    once, and xor the result with the *unpermuted* R. `withXor`, when given, is
    folded into the unpermuted copy only — that is how a later pass adds to the
    block already in memory. */
function compressBlocks(x: bigint[], y: bigint[], withXor?: bigint[]): bigint[] {
  const r: bigint[] = new Array(BLOCK_WORDS);
  const tmp: bigint[] = new Array(BLOCK_WORDS);
  for (let i = 0; i < BLOCK_WORDS; i++) {
    r[i] = x[i] ^ y[i];
    tmp[i] = withXor ? r[i] ^ withXor[i] : r[i];
  }
  permute(r);
  const out: bigint[] = new Array(BLOCK_WORDS);
  for (let i = 0; i < BLOCK_WORDS; i++) out[i] = tmp[i] ^ r[i];
  return out;
}

/** Derive a key with Argon2. Pure and synchronous; the cost is the point, so
    callers should expect it to take the time `memoryKiB × iterations` implies. */
export function argon2(
  type: Argon2Type,
  password: Uint8Array,
  params: Argon2Params,
): Uint8Array {
  const { memoryKiB, iterations, parallelism, hashLength, salt } = params;
  if (parallelism < 1 || parallelism > 0xffffff) throw new Error('argon2: bad parallelism');
  if (iterations < 1) throw new Error('argon2: bad iterations');
  if (hashLength < 4) throw new Error('argon2: hashLength too short');
  if (salt.length < 8) throw new Error('argon2: salt shorter than 8 bytes');

  const lanes = parallelism;
  // m' — the block count, rounded down to a multiple of 4 × lanes, minimum 8 × lanes.
  let mPrime = Math.floor(memoryKiB / (SYNC_POINTS * lanes)) * SYNC_POINTS * lanes;
  mPrime = Math.max(mPrime, 8 * lanes);
  const laneLength = mPrime / lanes;
  const segmentLength = laneLength / SYNC_POINTS;

  // H0: the initial 64-byte hash over every parameter, so the output depends on
  // all of them (RFC 9106 §3.2). Each variable-length input is preceded by its
  // own LE32 length; the secret key and associated data are unused, so they
  // contribute a zero length and nothing else — but they are still hashed.
  const typeIndex = TYPE_INDEX[type];
  const pre = new Uint8Array(40 + password.length + salt.length);
  const dv = new DataView(pre.buffer);
  let off = 0;
  const put32 = (n: number) => { dv.setUint32(off, n, true); off += 4; };
  put32(lanes); put32(hashLength); put32(memoryKiB); put32(iterations);
  put32(VERSION); put32(typeIndex);
  put32(password.length); pre.set(password, off); off += password.length;
  put32(salt.length); pre.set(salt, off); off += salt.length;
  put32(0); // secret key length — unused
  put32(0); // associated data length — unused
  const h0 = blake2b(pre, 64);

  // First blocks of every lane: BLAKE2b(H0 || LE32(lane) || LE32(0/1)).
  const memory: bigint[][] = new Array(mPrime);
  for (let lane = 0; lane < lanes; lane++) {
    for (let idx = 0; idx < 2; idx++) {
      const b = new Uint8Array(72);
      b.set(h0, 0);
      new DataView(b.buffer).setUint32(64, idx, true);
      new DataView(b.buffer).setUint32(68, lane, true);
      memory[lane * laneLength + idx] = blockFromBytes(hPrime(b, BLOCK_BYTES), 0);
    }
  }

  const zero: bigint[] = new Array(BLOCK_WORDS).fill(0n);

  for (let pass = 0; pass < iterations; pass++) {
    for (let slice = 0; slice < SYNC_POINTS; slice++) {
      for (let lane = 0; lane < lanes; lane++) {
        // Argon2id behaves like Argon2i in the first half of the first pass and
        // like Argon2d afterwards; Argon2i addresses every segment that way.
        const dataIndependent =
          type === 'argon2i' || (type === 'argon2id' && pass === 0 && slice < SYNC_POINTS / 2);

        // Address generation state (data-independent modes only). The counter in
        // word 6 advances once per 128 addresses produced.
        const inputBlock: bigint[] = new Array(BLOCK_WORDS).fill(0n);
        if (dataIndependent) {
          inputBlock[0] = BigInt(pass);
          inputBlock[1] = BigInt(lane);
          inputBlock[2] = BigInt(slice);
          inputBlock[3] = BigInt(mPrime);
          inputBlock[4] = BigInt(iterations);
          inputBlock[5] = BigInt(typeIndex);
        }
        let addrBlock: bigint[] = zero;
        const genAddr = () => {
          inputBlock[6] += 1n;
          addrBlock = compressBlocks(zero, compressBlocks(zero, inputBlock));
        };

        // The first two blocks of every lane are already filled, so the first
        // segment starts at index 2 — and its address block must be generated
        // before the loop rather than at i = 0.
        const startIdx = pass === 0 && slice === 0 ? 2 : 0;
        if (dataIndependent && startIdx === 2) genAddr();

        for (let i = startIdx; i < segmentLength; i++) {
          const index = slice * segmentLength + i;
          const current = lane * laneLength + index;
          // A lane wraps: block 0 references the lane's own last block.
          const prev = index === 0
            ? lane * laneLength + laneLength - 1
            : current - 1;

          if (dataIndependent && i % 128 === 0) genAddr();
          const pseudoRand = dataIndependent ? addrBlock[i % 128] : memory[prev][0];

          const j1 = pseudoRand & MASK32;
          const j2 = (pseudoRand >> 32n) & MASK32;

          // Cannot reference another lane before the first slice is done.
          const refLane = pass === 0 && slice === 0 ? lane : Number(j2 % BigInt(lanes));
          const sameLane = refLane === lane;

          let areaSize: number;
          if (pass === 0) {
            areaSize = sameLane
              ? slice * segmentLength + i - 1
              : slice * segmentLength + (i === 0 ? -1 : 0);
          } else {
            areaSize = sameLane
              ? laneLength - segmentLength + i - 1
              : laneLength - segmentLength + (i === 0 ? -1 : 0);
          }
          if (areaSize < 1) areaSize = 1;

          // Map the 32-bit value onto the reference area (RFC 9106 §3.4). j1²
          // exceeds 2^53, so this must stay in BigInt.
          let rel = (j1 * j1) >> 32n;
          rel = BigInt(areaSize - 1) - ((BigInt(areaSize) * rel) >> 32n);

          const startPos = pass === 0 ? 0 : ((slice + 1) * segmentLength) % laneLength;
          const refIndex = Number((BigInt(startPos) + rel) % BigInt(laneLength));
          const ref = refLane * laneLength + refIndex;

          const next = compressBlocks(memory[prev], memory[ref], pass === 0 ? undefined : memory[current]);
          memory[current] = next;
        }
      }
    }
  }

  // The final block of each lane is xored together, then H' gives the key.
  let final = memory[laneLength - 1].slice();
  for (let lane = 1; lane < lanes; lane++) {
    const last = memory[lane * laneLength + laneLength - 1];
    for (let i = 0; i < BLOCK_WORDS; i++) final[i] ^= last[i];
  }
  return hPrime(blockToBytes(final), hashLength);
}

/** Argon2id with the given parameters — the app's KDF. */
export function argon2id(password: Uint8Array, params: Argon2Params): Uint8Array {
  return argon2('argon2id', password, params);
}
