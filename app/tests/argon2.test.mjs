/* Allfold — BLAKE2b and Argon2id tests.

   These do not assert "it runs". A KDF that is merely self-consistent is
   worthless: it will produce the same wrong key on every device and every test
   would pass. So every case here compares byte-for-byte against an
   implementation this file did not write — Node's own BLAKE2b and its native
   Argon2id (which is the reference C implementation), plus the published RFC
   vectors.

   Node is the oracle, not a dependency: `node:crypto` is used only in tests.
   The app ships `logic/argon2.ts`, which is pure TypeScript and runs in a
   browser, where WebCrypto has no Argon2 at all.

   The parameter sets are deliberately small. The point is correctness, and
   Argon2's cost is the point of Argon2 — running the production setting here
   would add seconds to every `npm test` for no extra assurance.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { argon2Sync, createHash, randomBytes } from 'node:crypto';

import { blake2b, blake2b512 } from '../src/logic/blake2b.ts';
import { argon2, argon2Async, argon2id, DEFAULT_PARAMS, STRONG_PARAMS } from '../src/logic/argon2.ts';

const hex = (b) => Buffer.from(b).toString('hex');
const utf8 = (s) => new TextEncoder().encode(s);

/* ---------------------------------------------------------------- BLAKE2b -- */

test('blake2b matches the RFC 7693 vectors', () => {
  // Appendix A: BLAKE2b-512 of "abc".
  assert.equal(
    hex(blake2b512(utf8('abc'))),
    'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d1'
    + '7d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923',
  );
  // The empty input, the other published constant.
  assert.equal(
    hex(blake2b512(new Uint8Array(0))),
    '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419'
    + 'd25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce',
  );
});

test('blake2b matches Node across input lengths that straddle the block size', () => {
  // 128 bytes is one block, so 127/128/129 catch an off-by-one in the final
  // block handling — the classic place a hand-written BLAKE2b goes wrong.
  for (const len of [0, 1, 63, 64, 65, 127, 128, 129, 255, 256, 257, 1000]) {
    const data = randomBytes(len);
    assert.equal(
      hex(blake2b512(new Uint8Array(data))),
      createHash('blake2b512').update(data).digest('hex'),
      `length ${len}`,
    );
  }
});

test('blake2b keyed mode matches the reference vector', () => {
  // Keyed BLAKE2b-512 with the key 00..3f over empty input. Node's `{ key }`
  // option silently ignores the key, so it cannot be the oracle here — this
  // constant is from the reference implementation's own test suite.
  const key = new Uint8Array(64).map((_, i) => i);
  assert.equal(
    hex(blake2b(new Uint8Array(0), 64, key)),
    '10ebb67700b1868efb4417987acf4690ae9d972fb7a590c2f02871799aaa4786'
    + 'b5e996e8f0f4eb981fc214b005f42d2ff4233499391653df7aefcbc13fc51568',
  );
});

test('blake2b refuses an output length it cannot produce', () => {
  // Argon2's H' asks for any length; BLAKE2b itself is 1..64. Silently
  // truncating or padding here would corrupt every key derived above 64 bytes.
  assert.throws(() => blake2b(new Uint8Array(0), 0), /out of range/);
  assert.throws(() => blake2b(new Uint8Array(0), 65), /out of range/);
});

/* ---------------------------------------------------------------- Argon2 -- */

/** Compare our Argon2id against Node's native one. Node is the reference
    implementation, so a mismatch is our bug with no room for interpretation. */
function sameAsNode(password, params, salt) {
  const pw = utf8(password);
  const s = utf8(salt);
  const mine = hex(argon2id(pw, { ...params, salt: s }));
  const node = hex(argon2Sync('argon2id', {
    message: Buffer.from(pw),
    nonce: Buffer.from(s),
    parallelism: params.parallelism,
    tagLength: params.hashLength,
    memory: params.memoryKiB,
    passes: params.iterations,
  }));
  assert.equal(mine, node, `m=${params.memoryKiB} t=${params.iterations} p=${params.parallelism}`);
}

test('argon2id matches the reference implementation at a single lane', () => {
  // One lane is the case the app uses, so it is checked at several memory sizes
  // — a wrong block-index mapping shows up only once there are enough blocks to
  // index wrongly.
  for (const memoryKiB of [8, 64, 1024, 2048]) {
    sameAsNode('password', { memoryKiB, iterations: 1, parallelism: 1, hashLength: 32 }, 'saltsaltsaltsalt');
  }
});

test('argon2id matches the reference implementation across passes', () => {
  // Passes 2+ xor into existing memory rather than overwriting it, which is the
  // branch a single-pass test never reaches.
  sameAsNode('password', { memoryKiB: 1024, iterations: 2, parallelism: 1, hashLength: 32 }, 'saltsaltsaltsalt');
  sameAsNode('password', { memoryKiB: 1024, iterations: 3, parallelism: 1, hashLength: 32 }, 'saltsaltsaltsalt');
});

test('argon2id matches the reference implementation across lanes', () => {
  // Multiple lanes exercise the cross-lane reference and the lane-length
  // division, which a single-lane test cannot catch.
  sameAsNode('password', { memoryKiB: 1024, iterations: 1, parallelism: 2, hashLength: 32 }, 'saltsaltsaltsalt');
  sameAsNode('password', { memoryKiB: 4096, iterations: 1, parallelism: 4, hashLength: 32 }, 'saltsaltsaltsalt');
});

test('argon2id matches the reference implementation at other output lengths', () => {
  // 32 is the AES-256 key; the others pin H' for the shorter and longer cases.
  for (const hashLength of [16, 24, 48, 64]) {
    sameAsNode('password', { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength }, 'saltsaltsaltsalt');
  }
});

test('argon2id stretches beyond one hash for a long output', () => {
  // Above 64 bytes H' chains BLAKE2b rather than truncating, so this is the only
  // case that exercises the loop. 100 bytes is not a power of two on purpose.
  sameAsNode('password', { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 100 }, 'saltsaltsaltsalt');
});

test('argon2id is sensitive to the password, the salt and every parameter', () => {
  const base = {
    memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32,
  };
  const salt = utf8('saltsaltsaltsalt');
  const a = hex(argon2id(utf8('password'), { ...base, salt }));

  // Each input must change the output. A parameter that is read but not hashed
  // into H0 would show up here as an unchanged key — which would mean two
  // different vault configurations could derive the same key.
  assert.notEqual(a, hex(argon2id(utf8('passwore'), { ...base, salt })), 'password');
  assert.notEqual(a, hex(argon2id(utf8('password'), { ...base, salt: utf8('othersaltothers') })), 'salt');
  assert.notEqual(a, hex(argon2id(utf8('password'), { ...base, salt, iterations: 2 })), 'iterations');
  assert.notEqual(a, hex(argon2id(utf8('password'), { ...base, salt, memoryKiB: 512 })), 'memory');
  assert.notEqual(a, hex(argon2id(utf8('password'), { ...base, salt, hashLength: 31 })), 'hashLength');
});

test('argon2id refuses parameters that would weaken it silently', () => {
  const base = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };
  // A salt shorter than 8 bytes, and zero passes, are refused rather than
  // quietly producing a weak key.
  assert.throws(() => argon2id(utf8('pw'), { ...base, salt: utf8('short') }), /salt/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, iterations: 0, salt: utf8('saltsaltsaltsalt') }), /iterations/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, parallelism: 0, salt: utf8('saltsaltsaltsalt') }), /parallelism/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, hashLength: 3, salt: utf8('saltsaltsaltsalt') }), /hashLength/);
  // Degenerate memory was accepted and silently derived at the 8 KiB×lanes floor,
  // so a "vault" could be minted with roughly no memory-hardness at all.
  assert.throws(() => argon2id(utf8('pw'), { ...base, memoryKiB: 0, salt: utf8('saltsaltsaltsalt') }), /memoryKiB/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, memoryKiB: -100, salt: utf8('saltsaltsaltsalt') }), /memoryKiB/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, memoryKiB: 1, salt: utf8('saltsaltsaltsalt') }), /memoryKiB/);
});

test('argon2id refuses non-integer parameters rather than deriving a non-standard key', () => {
  // `iterations: 1.5` used to run two passes while H0 encoded "1" — a key that no
  // standard Argon2 reproduces, including this one at either value.
  const base = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };
  const salt = utf8('saltsaltsaltsalt');
  assert.throws(() => argon2id(utf8('pw'), { ...base, iterations: 1.5, salt }), /iterations/);
  assert.throws(() => argon2id(utf8('pw'), { ...base, memoryKiB: 256.5, salt }), /memoryKiB/);
  // A fractional lane count used to throw a raw TypeError out of the index maths.
  assert.throws(() => argon2id(utf8('pw'), { ...base, parallelism: 1.5, salt }), /parallelism/);
});

/* ------------------------------------------------- async driver ---------- */

test('the async driver produces exactly the bytes the sync one does', async () => {
  // The whole point of one generator behind two drivers: an unlock that runs
  // yielding and one that runs blocking must derive the same key, or a vault
  // written by one build would not open in another.
  const salt = utf8('saltsaltsaltsalt');
  for (const params of [
    { memoryKiB: 64, iterations: 1, parallelism: 1, hashLength: 32, salt },
    { memoryKiB: 256, iterations: 2, parallelism: 1, hashLength: 32, salt },
    { memoryKiB: 512, iterations: 2, parallelism: 2, hashLength: 32, salt },
    { memoryKiB: 128, iterations: 1, parallelism: 1, hashLength: 64, salt },
  ]) {
    const sync = hex(argon2id(utf8('passphrase'), params));
    const async = hex(await argon2Async('argon2id', utf8('passphrase'), params));
    assert.equal(async, sync, `params ${JSON.stringify({ ...params, salt: '…' })}`);
  }
});

test('the async driver really does yield, rather than running straight through', async () => {
  // A driver that never yielded would pass the byte-equality test above while
  // still freezing the UI — so count the yields.
  let yields = 0;
  await argon2Async(
    'argon2id',
    utf8('passphrase'),
    { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32, salt: utf8('saltsaltsaltsalt') },
    async () => { yields++; },
  );
  // 256 KiB is 256 blocks, so 4 yields of 64. Assert a range rather than an
  // exact count: the block count is an implementation detail, the fact that it
  // yields repeatedly is the contract.
  assert.ok(yields >= 3, `expected repeated yields, got ${yields}`);
});

test('the default yield works where MessageChannel does not exist — Hermes', async () => {
  // Hermes, the engine React Native runs on, has no MessageChannel, and the
  // default yield used one unguarded. Every passphrase and every encrypted
  // backup therefore threw "Property 'MessageChannel' does not exist" on a
  // phone, while the web build and this suite — both of which do have it —
  // stayed green. Delete the global to stand in for the phone.
  const params = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32, salt: utf8('saltsaltsaltsalt') };
  const saved = globalThis.MessageChannel;
  delete globalThis.MessageChannel;
  try {
    assert.equal(typeof globalThis.MessageChannel, 'undefined', 'the global did not go away');
    const out = await argon2Async('argon2id', utf8('passphrase'), params);
    assert.equal(hex(out), hex(argon2id(utf8('passphrase'), params)));
  } finally {
    globalThis.MessageChannel = saved;
  }
});

test('the async driver still validates its parameters', async () => {
  const base = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };
  await assert.rejects(
    () => argon2Async('argon2id', utf8('pw'), { ...base, salt: utf8('short') }, async () => {}),
    /salt/,
  );
  await assert.rejects(
    () => argon2Async('argon2id', utf8('pw'), { ...base, iterations: 0, salt: utf8('saltsaltsaltsalt') }, async () => {}),
    /iterations/,
  );
});

test('the sync and async drivers agree across every variant', async () => {
  const salt = utf8('saltsaltsaltsalt');
  for (const type of ['argon2d', 'argon2i', 'argon2id']) {
    const params = { memoryKiB: 256, iterations: 2, parallelism: 1, hashLength: 32, salt };
    assert.equal(
      hex(await argon2Async(type, utf8('pw'), params)),
      hex(argon2(type, utf8('pw'), params)),
      type,
    );
  }
});

/* -------------------------------------------------- parameter sets ------ */

test('both RFC 9106 parameter sets are real, usable settings', async () => {
  // STRONG_PARAMS is not called by the app yet: it is the first of RFC 9106's
  // two recommended settings, kept for the native phase where a device can
  // afford 46 MiB. The project holds at zero dead code, so this test is what
  // marks it as deliberate rather than forgotten — and it also pins that the
  // stronger set really is stronger, so the names cannot quietly swap.
  const salt = utf8('saltsaltsaltsalt');
  assert.ok(
    STRONG_PARAMS.memoryKiB > DEFAULT_PARAMS.memoryKiB,
    'STRONG_PARAMS must cost more memory than DEFAULT_PARAMS',
  );
  for (const params of [DEFAULT_PARAMS, STRONG_PARAMS]) {
    const key = await argon2Async('argon2id', utf8('passphrase'), { ...params, salt });
    assert.equal(key.length, params.hashLength);
    // Each must match the reference implementation, so neither is a typo.
    assert.equal(
      hex(key),
      hex(argon2Sync('argon2id', {
        message: Buffer.from('passphrase'),
        nonce: Buffer.from(salt),
        memory: params.memoryKiB,
        passes: params.iterations,
        parallelism: params.parallelism,
        tagLength: params.hashLength,
      })),
      JSON.stringify(params),
    );
  }
});
