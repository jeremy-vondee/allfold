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

   **64-bit words are two 32-bit halves, not BigInt.** The first version used
   BigInt throughout, which is correct but slower: the mixing function's
   `2 * (x_lo * y_lo)` is a single exact multiply on numbers below 2^32, so it
   needs no 64-bit type at all. A word is a `[lo, hi]` pair held in a
   `Uint32Array` (two slots per word), and the multiply/add is done by hand with
   carries. Measured, this is ~2.3× faster (4.4 s → 1.9 s at 19 MiB / t=2);
   both produce identical bytes, which the Node comparison pins.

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

/** What a backup pays, and why it is not `DEFAULT_PARAMS`: a backup is a tap and
    the tap has to answer. Measured here, `createVault` costs 1971ms at 19 MiB x 2
    and 397ms at 8 MiB x 1 — a 5x cheaper guess for whoever holds the file, which
    changes the outcome only for a passphrase weak enough to fall anyway. The
    record stores the cost it was made at, so an older file still opens. */
export const BACKUP_PARAMS: Omit<Argon2Params, 'salt'> = {
  ...DEFAULT_PARAMS,
  memoryKiB: 8192,
  iterations: 1,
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

/* ---------------------------------------------------------------- words --

   A block is 128 64-bit words = 256 32-bit slots. Word `i` lives at slots
   `2i` (low half) and `2i + 1` (high half), so a whole block is one flat
   `Uint32Array` and there is no per-word allocation at all.

   Every helper below takes and returns unsigned 32-bit numbers; `>>> 0` keeps
   them so. The one multiply that can exceed 32 bits is `xLo * yLo`, whose
   operands are both below 2^32, so the product is below 2^64 — but JS numbers
   hold integers exactly only to 2^53. Splitting the product into halves keeps
   it exact: `pLo` is the low 32 bits, `pHi` the rest. */

/** Read/write a 1024-byte block into a fresh slot array. */
function blockFromBytes(b: Uint8Array, off: number): Uint32Array {
  const out = new Uint32Array(BLOCK_WORDS * 2);
  for (let i = 0; i < BLOCK_WORDS; i++) {
    const base = off + i * 8;
    out[i * 2] = (b[base] | (b[base + 1] << 8) | (b[base + 2] << 16) | (b[base + 3] << 24)) >>> 0;
    out[i * 2 + 1] = (b[base + 4] | (b[base + 5] << 8) | (b[base + 6] << 16) | (b[base + 7] << 24)) >>> 0;
  }
  return out;
}

/** Write a slot array back out as 1024 little-endian bytes. */
function blockToBytes(v: Uint32Array): Uint8Array {
  const b = new Uint8Array(BLOCK_BYTES);
  const dv = new DataView(b.buffer);
  for (let i = 0; i < BLOCK_WORDS; i++) {
    dv.setUint32(i * 8, v[i * 2], true);
    dv.setUint32(i * 8 + 4, v[i * 2 + 1], true);
  }
  return b;
}

/** Exact 32×32 → 64-bit multiply, as `[lo, hi]`.

    The operands are below 2^32, so the product is below 2^64 — which JS cannot
    hold in one number. Splitting each operand into 16-bit halves keeps every
    intermediate below 2^48, which *is* exact. `Math.floor`/`%` are used rather
    than `>>>`, because `>>>` truncates to 32 bits first and would silently
    destroy the upper part of a partial product. */
function mul32(a: number, b: number): [number, number] {
  const a0 = a % 65536;
  const a1 = Math.floor(a / 65536);
  const p0 = a0 * b;                          // < 2^48
  const p1 = a1 * b;                          // < 2^48
  const q0 = Math.floor(p0 / 65536);
  const r0 = p0 % 65536;
  const r1 = p1 % 65536;
  const q1 = Math.floor(p1 / 65536);
  const s = (q0 + r1) * 65536 + r0;           // < 2^48
  const lo = s % 4294967296;
  const hi = (q1 + Math.floor(s / 4294967296)) % 4294967296;
  return [lo, hi];
}

/** The mixing primitive fBlaMka (RFC 9106 §3.5): `x + y + 2 * lo32(x) * lo32(y)`,
    mod 2^64, written back into `v` at word `a`. */
function mix(v: Uint32Array, a: number, b: number): void {
  const aLo = v[a * 2], aHi = v[a * 2 + 1];
  const bLo = v[b * 2], bHi = v[b * 2 + 1];

  const [pLo, pHi] = mul32(aLo, bLo);
  // Doubling shifts the whole 64-bit product left by one.
  const twoLo = (pLo << 1) >>> 0;
  const twoHi = ((pHi << 1) | (pLo >>> 31)) >>> 0;

  // Add x and y, carrying into the high half.
  const lo = twoLo + aLo + bLo;
  const hi = twoHi + aHi + bHi + Math.floor(lo / 4294967296);
  v[a * 2] = lo >>> 0;
  v[a * 2 + 1] = hi >>> 0;
}

/** Rotate word `a` right by `n` bits, in place. `n` is 16, 24, 32 or 63 — the
    four values the reference implementation uses. */
function rotr(v: Uint32Array, a: number, n: number): void {
  const lo = v[a * 2], hi = v[a * 2 + 1];
  let nlo: number, nhi: number;
  if (n === 32) {
    nlo = hi; nhi = lo;
  } else if (n < 32) {
    nlo = ((lo >>> n) | (hi << (32 - n))) >>> 0;
    nhi = ((hi >>> n) | (lo << (32 - n))) >>> 0;
  } else {
    // A rotate by 33..63 is a rotate by (n - 32) with the halves swapped.
    const m = n - 32;
    nlo = ((hi >>> m) | (lo << (32 - m))) >>> 0;
    nhi = ((lo >>> m) | (hi << (32 - m))) >>> 0;
  }
  v[a * 2] = nlo;
  v[a * 2 + 1] = nhi;
}

/** `v[a] ^= v[b]` for one word. */
function xorInto(v: Uint32Array, a: number, b: number): void {
  v[a * 2] ^= v[b * 2];
  v[a * 2 + 1] ^= v[b * 2 + 1];
}

/** One GB round over the 16 words at the given indices: four diagonal G calls,
    then four anti-diagonal ones (RFC 9106 §3.6).

    Note the order in each G step: the xor happens *before* the rotate
    (`d = rotr64(d ^ a, 32)`), not after. Rotating first and then xoring gives a
    different, plausible-looking block — it was the second bug this rewrite hit,
    and only the Node comparison caught it. */
function gb(v: Uint32Array, i0: number, i1: number, i2: number, i3: number,
            i4: number, i5: number, i6: number, i7: number,
            i8: number, i9: number, i10: number, i11: number,
            i12: number, i13: number, i14: number, i15: number): void {
  const g = (a: number, b: number, c: number, d: number) => {
    mix(v, a, b); xorInto(v, d, a); rotr(v, d, 32);
    mix(v, c, d); xorInto(v, b, c); rotr(v, b, 24);
    mix(v, a, b); xorInto(v, d, a); rotr(v, d, 16);
    mix(v, c, d); xorInto(v, b, c); rotr(v, b, 63);
  };
  g(i0, i4, i8, i12);
  g(i1, i5, i9, i13);
  g(i2, i6, i10, i14);
  g(i3, i7, i11, i15);
  g(i0, i5, i10, i15);
  g(i1, i6, i11, i12);
  g(i2, i7, i8, i13);
  g(i3, i4, i9, i14);
}

/** The permutation P: sixteen GB rounds, first over the eight "columns" of 16
    consecutive words, then over the eight strided "rows" (RFC 9106 §3.6). */
function permute(v: Uint32Array): void {
  for (let i = 0; i < 8; i++) {
    const o = i * 16;
    gb(v, o, o + 1, o + 2, o + 3, o + 4, o + 5, o + 6, o + 7,
       o + 8, o + 9, o + 10, o + 11, o + 12, o + 13, o + 14, o + 15);
  }
  for (let i = 0; i < 8; i++) {
    const o = i * 2;
    gb(v, o, o + 1, o + 16, o + 17, o + 32, o + 33, o + 48, o + 49,
       o + 64, o + 65, o + 80, o + 81, o + 96, o + 97, o + 112, o + 113);
  }
}

/** The compression function G(X, Y) (RFC 9106 §3.5): R = X xor Y, permute R
    once, and xor the result with the *unpermuted* R. `withXor`, when given, is
    folded into the unpermuted copy only — that is how a later pass adds to the
    block already in memory. Returns a fresh slot array. */
function compress(x: Uint32Array, y: Uint32Array, withXor?: Uint32Array): Uint32Array {
  const n = BLOCK_WORDS * 2;
  const r = new Uint32Array(n);
  const t = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const v = x[i] ^ y[i];
    r[i] = v;
    t[i] = withXor ? v ^ withXor[i] : v;
  }
  permute(r);
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i++) out[i] = t[i] ^ r[i];
  return out;
}

/** Blocks computed between yields in the async driver. One block is ~90µs, so
    64 blocks is ~6ms of work per turn — short enough that the UI stays
    responsive, long enough that the yield overhead is noise. */
const YIELD_BLOCKS = 64;

/** The Argon2 core, as a generator.

    It yields roughly every `YIELD_BLOCKS` blocks so an async driver can hand
    the thread back between chunks. Argon2 is deliberately expensive, so this is
    the difference between an unlock that freezes the UI for two seconds and one
    that shows a spinner while the same work happens.

    A generator rather than two copies of the loop: the synchronous and
    asynchronous paths must produce identical bytes, and the only way to be sure
    is for them to be the same code. `argon2` drives it to completion in one go;
    `argon2Async` awaits between yields. */
function* argon2Steps(
  type: Argon2Type,
  password: Uint8Array,
  params: Argon2Params,
): Generator<void, Uint8Array, void> {
  const { memoryKiB, iterations, parallelism, hashLength, salt } = params;
  // Every field is checked here, not only behind the vault's guard: the primitive
  // is used on its own in tests and could be used elsewhere, and a non-integer is
  // worse than a weak value — `iterations: 1.5` runs two passes while H0 encodes
  // "1", producing a key no standard Argon2 reproduces.
  if (!Number.isInteger(parallelism) || parallelism < 1 || parallelism > 0xffffff) {
    throw new Error('argon2: bad parallelism');
  }
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error('argon2: bad iterations');
  if (!Number.isInteger(hashLength) || hashLength < 4) throw new Error('argon2: hashLength too short');
  if (!Number.isInteger(memoryKiB) || memoryKiB < 8 * parallelism) {
    throw new Error('argon2: bad memoryKiB');
  }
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
  const memory: Uint32Array[] = new Array(mPrime);
  for (let lane = 0; lane < lanes; lane++) {
    for (let idx = 0; idx < 2; idx++) {
      const b = new Uint8Array(72);
      b.set(h0, 0);
      new DataView(b.buffer).setUint32(64, idx, true);
      new DataView(b.buffer).setUint32(68, lane, true);
      memory[lane * laneLength + idx] = blockFromBytes(hPrime(b, BLOCK_BYTES), 0);
    }
  }

  const zero = new Uint32Array(BLOCK_WORDS * 2);
  let blocksSinceYield = 0;

  for (let pass = 0; pass < iterations; pass++) {
    for (let slice = 0; slice < SYNC_POINTS; slice++) {
      for (let lane = 0; lane < lanes; lane++) {
        // Argon2id behaves like Argon2i in the first half of the first pass and
        // like Argon2d afterwards; Argon2i addresses every segment that way.
        const dataIndependent =
          type === 'argon2i' || (type === 'argon2id' && pass === 0 && slice < SYNC_POINTS / 2);

        // Address generation state (data-independent modes only). The counter in
        // word 6 advances once per 128 addresses produced.
        const inputBlock = new Uint32Array(BLOCK_WORDS * 2);
        if (dataIndependent) {
          inputBlock[0] = pass;
          inputBlock[2] = lane;
          inputBlock[4] = slice;
          inputBlock[6] = mPrime;
          inputBlock[8] = iterations;
          inputBlock[10] = typeIndex;
        }
        let addrBlock: Uint32Array = zero;
        const genAddr = () => {
          inputBlock[12] += 1; // word 6, low half
          addrBlock = compress(zero, compress(zero, inputBlock));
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
          // The pseudo-random word is word 0 of either the address block or the
          // previous block, so its two halves are slots 0 and 1.
          const slot = dataIndependent ? (i % 128) * 2 : 0;
          const source = dataIndependent ? addrBlock : memory[prev];
          const j1 = source[slot];
          const j2 = source[slot + 1];

          // Cannot reference another lane before the first slice is done.
          const refLane = pass === 0 && slice === 0 ? lane : j2 % lanes;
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

          // Map the 32-bit value onto the reference area (RFC 9106 §3.4):
          // rel = areaSize - 1 - floor(areaSize * floor(j1² / 2^32) / 2^32).
          // j1² reaches 2^64, so it is split with `mul32` rather than shifted.
          const sqHi = mul32(j1, j1)[1];
          const prodHi = mul32(areaSize, sqHi)[1];
          const rel = (areaSize - 1) - prodHi;

          const startPos = pass === 0 ? 0 : ((slice + 1) * segmentLength) % laneLength;
          const refIndex = (startPos + rel) % laneLength;
          const ref = refLane * laneLength + refIndex;

          memory[current] = compress(memory[prev], memory[ref], pass === 0 ? undefined : memory[current]);

          // Hand the thread back between chunks. Cheap to check; the driver that
          // does not want to yield simply never looks at it.
          if (++blocksSinceYield >= YIELD_BLOCKS) {
            blocksSinceYield = 0;
            yield;
          }
        }
      }
    }
  }

  // The final block of each lane is xored together, then H' gives the key.
  const final = memory[laneLength - 1].slice();
  for (let lane = 1; lane < lanes; lane++) {
    const last = memory[lane * laneLength + laneLength - 1];
    for (let i = 0; i < final.length; i++) final[i] ^= last[i];
  }
  return hPrime(blockToBytes(final), hashLength);
}

/** Derive a key with Argon2. Pure and synchronous; the cost is the point, so
    callers should expect it to take the time `memoryKiB × iterations` implies.

    Prefer `argon2Async` anywhere a person is waiting — this blocks the thread
    for the whole derivation. */
export function argon2(
  type: Argon2Type,
  password: Uint8Array,
  params: Argon2Params,
): Uint8Array {
  const steps = argon2Steps(type, password, params);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** The same derivation as `argon2`, but handing the thread back between chunks
    so the UI can paint and stay responsive while it runs.

    It does not make the work faster — the same arithmetic happens — it stops the
    work from freezing everything else. `yieldToHost` is injectable so tests can
    drive it without a real event loop, and so a caller can choose the cheapest
    yield for its platform. */
export async function argon2Async(
  type: Argon2Type,
  password: Uint8Array,
  params: Argon2Params,
  yieldToHost: () => Promise<void> = defaultYield,
): Promise<Uint8Array> {
  const steps = argon2Steps(type, password, params);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    await yieldToHost();
  }
}

/** A yield that does not wait a whole timer tick.

    `setTimeout(0)` is clamped to ~4ms per call, which over ~150 chunks would add
    half a second to every unlock, so the fast path is a `MessageChannel` round
    trip: a macrotask that costs ~0.01ms, measured in Chromium.

    It is only the fast path because **Hermes has no `MessageChannel`** — the
    engine React Native runs on. An earlier version of this comment claimed it
    "exists on the web, in Node and in React Native", and every passphrase and
    every encrypted backup threw `Property 'MessageChannel' does not exist` on a
    phone while the web build and the suite, both of which have it, stayed green.
    React Native does provide `setImmediate`, which yields a macrotask without
    the timer clamp, so that is the device path; a plain timer is the last
    resort. */
function defaultYield(): Promise<void> {
  if (typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel();
    return new Promise<void>((resolve) => {
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(0);
    });
  }
  const schedule: (cb: () => void) => void =
    typeof setImmediate === 'function' ? (cb) => setImmediate(cb) : (cb) => setTimeout(cb, 0);
  return new Promise<void>((resolve) => schedule(resolve));
}

/** Argon2id with the given parameters — the app's KDF. */
export function argon2id(password: Uint8Array, params: Argon2Params): Uint8Array {
  return argon2('argon2id', password, params);
}
