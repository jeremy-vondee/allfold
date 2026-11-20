/* Allfold — vault and sync-protocol tests.

   Two things are pinned here, and they are different in kind.

   The **vault** tests are behavioural: a passphrase round-trips, a wrong one
   fails, a tampered blob fails, and a re-wrapped passphrase keeps the data key
   (so existing blobs still open). Those are properties, not values — there is no
   constant to compare, because the nonce and the salt are random every time.

   The **protocol** tests are pure and have no crypto in them: they pin the
   decisions `planPull` makes about a diverged device, a stale cursor and a
   replayed revision. These are the cases that would silently lose a user's edit,
   so each one is spelled out rather than left to an integration test.

   Deliberately small Argon2 parameters: the KDF is verified against the
   reference implementation in `argon2.test.mjs`, so there is nothing to prove by
   paying its cost again here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createVault, decrypt, encrypt, fromBase64, openBlob, randomBytes, rewrapVault,
  sealBlob, toBase64, unlockVault, deriveKey, CIPHER_ALGORITHM, KDF_ALGORITHM, KDF_LIMITS,
} from '../src/logic/vault.ts';
import {
  afterConflict, INITIAL_SYNC_STATE, markDirty, parseSyncState, planPull,
  recordPull, recordPush, shouldPush,
} from '../src/logic/sync.ts';

const utf8 = (s) => new TextEncoder().encode(s);
const str = (b) => new TextDecoder().decode(b);

/** Small, fast KDF parameters for the behavioural tests. */
const FAST = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };

/* ------------------------------------------------------------------ vault -- */

test('a vault round-trips its passphrase and recovers the same data key', async () => {
  const { vault, dataKey } = await createVault('correct horse battery staple', FAST);
  assert.equal(vault.kdf, KDF_ALGORITHM);
  assert.equal(dataKey.length, 32);

  const again = await unlockVault(vault, 'correct horse battery staple');
  assert.equal(toBase64(again), toBase64(dataKey));
});

test('the vault does not contain the data key in the clear', async () => {
  const { vault, dataKey } = await createVault('passphrase', FAST);
  const keyB64 = toBase64(dataKey);
  // The wrapped key and the check are both ciphertext; neither may equal the key.
  assert.notEqual(vault.wrappedKey, keyB64);
  assert.ok(!vault.wrappedKey.includes(keyB64));
  // The salt is stored in the clear on purpose — it is not secret.
  assert.ok(vault.kdfParams.salt.length > 0);
});

test('a wrong passphrase is refused, and says so', async () => {
  const { vault } = await createVault('password right', FAST);
  await assert.rejects(() => unlockVault(vault, 'password wrong'), /passphrase is not correct/);
});

test('a vault from a KDF this build does not know is refused, not guessed at', async () => {
  const { vault } = await createVault('password one', FAST);
  await assert.rejects(
    () => unlockVault({ ...vault, kdf: 'scrypt' }, 'password one'),
    /cannot open/,
  );
});

test('a blob round-trips through AES-GCM and keeps its baseSeq', async () => {
  const { dataKey } = await createVault('password one', FAST);
  const plaintext = utf8(JSON.stringify({ version: 1, wallets: [{ name: 'Secret £' }] }));
  const blob = await sealBlob(dataKey, plaintext, 7);

  assert.equal(blob.baseSeq, 7);
  assert.equal(str(await openBlob(dataKey, blob)), str(plaintext));
  // The ciphertext must not contain the plaintext.
  assert.ok(!blob.ciphertext.includes('Secret'));
});


test('a rewritten baseSeq fails to open, because the server must not be able to edit it', async () => {
  // baseSeq sits beside the ciphertext, not inside it, and it decides whether
  // planPull warns that an unsent local change was superseded. A server that
  // could rewrite it would suppress that warning and silently overwrite the
  // device's work, so it is authenticated as AES-GCM additional data.
  const { dataKey } = await createVault('password one', FAST);
  const blob = await sealBlob(dataKey, utf8('hello'), 5);

  assert.equal(str(await openBlob(dataKey, blob)), 'hello');
  for (const forged of [0, 4, 6, 99, 1e9]) {
    await assert.rejects(
      () => openBlob(dataKey, { ...blob, baseSeq: forged }),
      undefined,
      `a blob claiming baseSeq ${forged} must not open`,
    );
  }
});

test('a non-integer or negative baseSeq is refused rather than authenticated loosely', async () => {
  const { dataKey } = await createVault('password one', FAST);
  for (const bad of [-1, 1.5, NaN, Infinity]) {
    await assert.rejects(() => sealBlob(dataKey, utf8('x'), bad), /incomplete/);
  }
});

test('a tampered ciphertext fails to open rather than decrypting to something', async () => {
  const { dataKey } = await createVault('password one', FAST);
  const blob = await sealBlob(dataKey, utf8('hello'), 1);

  const raw = fromBase64(blob.ciphertext);
  raw[raw.length - 1] ^= 0xff;
  await assert.rejects(() => openBlob(dataKey, { ...blob, ciphertext: toBase64(raw) }));
});

test('a blob opened with the wrong data key fails', async () => {
  const a = await createVault('password one', FAST);
  const b = await createVault('password two', FAST);
  const blob = await sealBlob(a.dataKey, utf8('hello'), 1);
  await assert.rejects(() => openBlob(b.dataKey, blob));
});

test('each encryption uses a fresh nonce, so equal plaintexts differ', async () => {
  const { dataKey } = await createVault('password one', FAST);
  const plaintext = utf8('identical');
  const one = await sealBlob(dataKey, plaintext, 1);
  const two = await sealBlob(dataKey, plaintext, 1);
  // Identical ciphertext would mean a reused nonce, which breaks GCM outright.
  assert.notEqual(one.ciphertext, two.ciphertext);
});

test('re-wrapping the passphrase keeps the data key, so old blobs still open', async () => {
  const { vault, dataKey } = await createVault('old passphrase', FAST);
  const blob = await sealBlob(dataKey, utf8('kept'), 3);

  const rewrapped = await rewrapVault(vault, dataKey, 'new passphrase');

  const recovered = await unlockVault(rewrapped, 'new passphrase');
  assert.equal(toBase64(recovered), toBase64(dataKey));
  await assert.rejects(() => unlockVault(rewrapped, 'old passphrase'), /passphrase is not correct/);
  // The point of re-wrapping rather than re-encrypting: the dataset is untouched.
  assert.equal(str(await openBlob(recovered, blob)), 'kept');
});

test('a short ciphertext is rejected before it reaches the cipher', async () => {
  const { dataKey } = await createVault('password one', FAST);
  // Shorter than a nonce: there is nothing to decrypt, and this must not be
  // allowed to look like an empty plaintext.
  await assert.rejects(() => openBlob(dataKey, { ciphertext: toBase64(randomBytes(8)), baseSeq: 1 }), /incomplete/);
});

test('raw encrypt/decrypt is the inverse, including an empty payload', async () => {
  const key = randomBytes(32);
  for (const size of [0, 1, 15, 16, 17, 1024]) {
    const payload = randomBytes(size);
    const sealed = await encrypt(key, payload);
    assert.equal(toBase64(await decrypt(key, sealed)), toBase64(payload), `size ${size}`);
  }
});

test('a passphrase too short to be a secret is refused at creation', async () => {
  // An empty or one-character passphrase is not a weak secret, it is no secret:
  // anyone holding the vault record could open it. Refused in the logic so no
  // screen can create one by forgetting to check.
  await assert.rejects(() => createVault('', FAST), /at least 8 characters/);
  await assert.rejects(() => createVault('short', FAST), /at least 8 characters/);
  // Exactly the floor is allowed — the rule is a minimum, not a suggestion.
  const { vault } = await createVault('12345678', FAST);
  assert.equal(vault.kdf, KDF_ALGORITHM);
});

test('changing a passphrase cannot be a way to end up with none', async () => {
  const { vault, dataKey } = await createVault('a good passphrase', FAST);
  await assert.rejects(() => rewrapVault(vault, dataKey, ''), /at least 8 characters/);
  await assert.rejects(() => rewrapVault(vault, dataKey, 'tiny'), /at least 8 characters/);
});

test('a vault cannot be created with KDF parameters the unlock path would refuse', async () => {
  // `createVault` used to skip the check the unlock path runs, so a caller passing
  // overrides could mint a vault this build would then refuse to open, or one with
  // degenerate parameters. The same guard now runs on both paths.
  await assert.rejects(() => createVault('a good passphrase', { ...FAST, memoryKiB: 4 }), /damaged/);
  await assert.rejects(() => createVault('a good passphrase', { ...FAST, memoryKiB: 0 }), /damaged/);
  await assert.rejects(() => createVault('a good passphrase', { ...FAST, iterations: 0 }), /damaged/);
  await assert.rejects(() => createVault('a good passphrase', { ...FAST, hashLength: 16 }), /damaged/);
  // The ordinary path is unaffected.
  const { vault } = await createVault('a good passphrase', FAST);
  assert.equal(vault.kdfParams.memoryKiB, FAST.memoryKiB);
});

test('the cipher name is a constant a future build can rely on', () => {
  // Named so an envelope written today is not reinterpreted later.
  assert.equal(CIPHER_ALGORITHM, 'AES-GCM');
});

/* --------------------------------------------------------------- protocol -- */

test('planPull reports up-to-date when the server has nothing newer', () => {
  const action = planPull({ lastSeq: 5 }, [], { baseSeq: 5, dirty: false });
  assert.deepEqual(action, { kind: 'up-to-date' });
});

test('planPull returns fresh revisions oldest-first', () => {
  const revisions = [
    { seq: 9, ciphertext: 'c', baseSeq: 8 },
    { seq: 7, ciphertext: 'a', baseSeq: 6 },
    { seq: 8, ciphertext: 'b', baseSeq: 7 },
  ];
  const action = planPull({ lastSeq: 6 }, revisions, { baseSeq: 6, dirty: false });
  assert.equal(action.kind, 'pull');
  assert.deepEqual(action.revisions.map((r) => r.seq), [7, 8, 9]);
});

test('planPull filters revisions the device already has, so the cursor only moves forward', () => {
  // A replaying or buggy server returning old rows must not rewind the device.
  const revisions = [
    { seq: 3, ciphertext: 'old', baseSeq: 2 },
    { seq: 4, ciphertext: 'new', baseSeq: 3 },
  ];
  const action = planPull({ lastSeq: 3 }, revisions, { baseSeq: 3, dirty: false });
  assert.equal(action.kind, 'pull');
  assert.deepEqual(action.revisions.map((r) => r.seq), [4]);
});

test('planPull flags a superseded local change instead of silently dropping it', () => {
  // The device edited on top of seq 5; the server has since moved to 6. Under
  // Option A the server wins — but the caller is told, so it can warn.
  const action = planPull({ lastSeq: 5 }, [{ seq: 6, ciphertext: 'x', baseSeq: 5 }], { baseSeq: 5, dirty: true });
  assert.equal(action.kind, 'pull-superseded');
  assert.equal(action.supersededBaseSeq, 5);
});

test('planPull does not call a first sign-in a conflict', () => {
  // Nothing local yet: pulling the server's history is not a supersede.
  const action = planPull({ lastSeq: 0 }, [{ seq: 1, ciphertext: 'x', baseSeq: 0 }], { baseSeq: 0, dirty: true });
  assert.equal(action.kind, 'pull');
});

test('shouldPush needs both a change and the user opting in', () => {
  assert.equal(shouldPush({ dirty: true, syncEnabled: true }), true);
  // Sync off means nothing ever leaves, even with unsent changes.
  assert.equal(shouldPush({ dirty: true, syncEnabled: false }), false);
  assert.equal(shouldPush({ dirty: false, syncEnabled: true }), false);
});

test('a refused push means pull first, an accepted one does not', () => {
  assert.equal(afterConflict({ kind: 'conflict', headSeq: 9 }), 'pull-then-retry');
  assert.equal(afterConflict({ kind: 'accepted', seq: 9 }), 'accepted');
});

test('a corrupt sync state falls back to sync off', () => {
  // The one failure that leaks data is enabling sync by accident, so anything
  // that is not a literal `true` is off.
  assert.equal(parseSyncState(null).enabled, false);
  assert.equal(parseSyncState({}).enabled, false);
  assert.equal(parseSyncState({ enabled: 'true' }).enabled, false);
  assert.equal(parseSyncState({ enabled: 1 }).enabled, false);
  assert.equal(parseSyncState({ enabled: true }).enabled, true);
});

test('a corrupt cursor falls back to zero rather than a negative or NaN seq', () => {
  assert.equal(parseSyncState({ lastSeq: -3 }).lastSeq, 0);
  assert.equal(parseSyncState({ lastSeq: Number.NaN }).lastSeq, 0);
  assert.equal(parseSyncState({ lastSeq: 'x' }).lastSeq, 0);
  assert.equal(parseSyncState({ lastSeq: 4.7 }).lastSeq, 4);
});

test('the cursor only ever moves forward', () => {
  const pulled = recordPull({ ...INITIAL_SYNC_STATE, enabled: true, dirty: true }, 5);
  assert.equal(pulled.lastSeq, 5);
  assert.equal(pulled.dirty, false);

  // An out-of-order older revision must not rewind it.
  assert.equal(recordPull(pulled, 3).lastSeq, 5);
  assert.equal(recordPush(pulled, 2).lastSeq, 5);
  assert.equal(recordPush(pulled, 8).lastSeq, 8);
});

test('markDirty is idempotent and does not enable sync', () => {
  const off = { ...INITIAL_SYNC_STATE };
  const dirty = markDirty(off);
  assert.equal(dirty.dirty, true);
  // Marking a change dirty must never turn sync on by itself.
  assert.equal(dirty.enabled, false);
  assert.equal(markDirty(dirty), dirty, 'a second call returns the same object');
});

/* ------------------------------------------------ the key derivation ---- */

// deriveKey is the one seam every vault operation goes through, and it had no
// direct test — its correctness was only ever implied by a round trip, which
// would still pass if it ignored a parameter it should have hashed.
test('deriveKey is deterministic for the same passphrase and parameters', async () => {
  const { vault } = await createVault('passphrase one', FAST);
  const a = await deriveKey('passphrase one', vault.kdfParams);
  const b = await deriveKey('passphrase one', vault.kdfParams);
  assert.equal(toBase64(a), toBase64(b));
  assert.equal(a.length, vault.kdfParams.hashLength);
});

test('deriveKey depends on the passphrase and on every stored parameter', async () => {
  const { vault } = await createVault('passphrase one', FAST);
  const p = vault.kdfParams;
  const base = toBase64(await deriveKey('passphrase one', p));

  assert.notEqual(toBase64(await deriveKey('passphrase two', p)), base, 'passphrase');
  assert.notEqual(toBase64(await deriveKey('passphrase one', { ...p, memoryKiB: 128 })), base, 'memoryKiB');
  assert.notEqual(toBase64(await deriveKey('passphrase one', { ...p, iterations: 2 })), base, 'iterations');
  assert.notEqual(
    toBase64(await deriveKey('passphrase one', { ...p, salt: toBase64(randomBytes(16)) })),
    base,
    'salt',
  );
});

test('the key deriveKey returns is the one that unwraps the data key', async () => {
  // The tie between the two halves: if deriveKey and unlockVault ever derived
  // differently, this is what would notice.
  const { vault, dataKey } = await createVault('passphrase one', FAST);
  const kek = await deriveKey('passphrase one', vault.kdfParams);
  assert.equal(toBase64(await decrypt(kek, fromBase64(vault.wrappedKey))), toBase64(dataKey));
});

/* ------------------------------------- a hostile server's kdfParams ------ */

// `kdfParams` arrive in the VaultRecord the server returns, and the server is
// untrusted by design. Before these bounds existed, a crafted record sized the
// derivation's memory array directly: 100 MB measured a 5.1s hang and anything
// larger killed the process. Every case below must be refused *fast* — an
// assertion that it merely throws would still pass if it threw after five
// seconds of work.
test('a vault demanding absurd KDF parameters is refused, not attempted', async () => {
  const salt = toBase64(randomBytes(16));
  const cases = [
    ['4 TB of memory', { memoryKiB: 4_000_000_000, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['100 MB of memory', { memoryKiB: 100_000, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['a million passes', { memoryKiB: 256, iterations: 1_000_000, parallelism: 1, hashLength: 32 }],
    ['16.7m lanes', { memoryKiB: 256, iterations: 1, parallelism: 16_777_215, hashLength: 32 }],
    ['a gigabyte-long key', { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 1_000_000_000 }],
    ['a fractional memory', { memoryKiB: 1.5, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['NaN memory', { memoryKiB: NaN, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['Infinity memory', { memoryKiB: Infinity, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['a negative memory', { memoryKiB: -1, iterations: 1, parallelism: 1, hashLength: 32 }],
    ['zero passes', { memoryKiB: 256, iterations: 0, parallelism: 1, hashLength: 32 }],
    ['zero lanes', { memoryKiB: 256, iterations: 1, parallelism: 0, hashLength: 32 }],
    // Each value is individually under its ceiling; the *product* is not. This is
    // the case per-parameter caps miss: 50k KiB is a legal memory and 4 a legal
    // pass count, but together they are twice the work this app will do.
    ['legal memory for more passes than the budget', { memoryKiB: 50_000, iterations: 4, parallelism: 1, hashLength: 32 }],
  ];
  for (const [label, params] of cases) {
    const t0 = Date.now();
    await assert.rejects(
      () => deriveKey('passphrase', { ...params, salt }),
      /damaged|more work than the app allows/,
      label,
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 250, `${label} was refused but took ${elapsed}ms — it was attempted`);
  }
});

test('unlockVault refuses a hostile record before deriving anything', async () => {
  // The attack path a user actually walks: the server hands back a record and the
  // app opens it. This is the whole finding, end to end.
  const evil = {
    kdf: 'argon2id',
    kdfParams: { memoryKiB: 4_000_000_000, iterations: 1, parallelism: 1, hashLength: 32, salt: toBase64(randomBytes(16)) },
    wrappedKey: toBase64(randomBytes(64)),
    check: toBase64(randomBytes(64)),
    createdAt: '2026-01-01T00:00:00Z',
  };
  const t0 = Date.now();
  await assert.rejects(() => unlockVault(evil, 'any passphrase'), /more work than the app allows|damaged|newer version/);
  assert.ok(Date.now() - t0 < 250, 'the hostile record was worked on before being refused');
});

test('a malformed or wrong-length salt is refused', async () => {
  const base = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };
  await assert.rejects(() => deriveKey('passphrase', { ...base, salt: 'not base64!!' }), /damaged/);
  await assert.rejects(() => deriveKey('passphrase', { ...base, salt: toBase64(randomBytes(8)) }), /damaged/);
});

test('the limits admit both RFC 9106 settings and bound the work a server can force', () => {
  // The bounds must sit above every legitimate setting and below anything that
  // would hold the thread for long. Both RFC 9106 recommendations fit.
  const rfc = [
    { memoryKiB: 19456, iterations: 2 },   // second recommended
    { memoryKiB: 47104, iterations: 1 },   // first recommended
  ];
  for (const p of rfc) {
    assert.ok(p.memoryKiB <= KDF_LIMITS.memoryKiB, `memoryKiB ${p.memoryKiB} must be allowed`);
    assert.ok(p.iterations <= KDF_LIMITS.iterations, `iterations ${p.iterations} must be allowed`);
    assert.ok(p.memoryKiB * p.iterations <= KDF_LIMITS.maxWork, `work for ${p.memoryKiB}x${p.iterations} must be allowed`);
  }
  // And the worst case the limits permit is bounded, not open-ended.
  assert.ok(KDF_LIMITS.memoryKiB * KDF_LIMITS.iterations > KDF_LIMITS.maxWork,
    'the product bound must be the binding constraint, not the per-parameter ceilings');
});

test('both RFC 9106 settings actually derive and unlock', async () => {
  // The bounds must not be so tight that a legitimate vault cannot open. Both
  // recommended settings derive normally.
  for (const memoryKiB of [19456, 47104]) {
    const { vault } = await createVault('passphrase one', { memoryKiB, iterations: 1, parallelism: 1 });
    assert.equal(vault.kdfParams.memoryKiB, memoryKiB);
    await assert.doesNotReject(() => unlockVault(vault, 'passphrase one'));
  }
});

/* -------------------------------- a hostile server's sequence numbers ---- */

// `seq` and `baseSeq` come from the server. They corrupt the cursor rather than
// the data, which is quieter: a wedged cursor means the device silently stops
// pulling, and nothing reports an error.
test('a revision carrying a non-integer seq is not applied', () => {
  const rev = (seq, baseSeq = 1) => ({ seq, baseSeq, ciphertext: 'AAAA' });
  for (const bad of [NaN, Infinity, -1, 1.5]) {
    const action = planPull({ lastSeq: 0 }, [rev(bad), rev(7)], { baseSeq: 0, dirty: false });
    assert.equal(action.kind, 'pull', `seq ${bad}`);
    assert.deepEqual(action.revisions.map((r) => r.seq), [7], `seq ${bad} should be dropped`);
  }
});

test('a revision carrying a non-integer baseSeq is not applied', () => {
  const rev = (seq, baseSeq) => ({ seq, baseSeq, ciphertext: 'AAAA' });
  const action = planPull({ lastSeq: 0 }, [rev(5, NaN), rev(6, Infinity), rev(7, 0)], { baseSeq: 0, dirty: false });
  assert.deepEqual(action.revisions.map((r) => r.seq), [7]);
});

test('the cursor cannot be wedged to Infinity or NaN by a server-reported seq', () => {
  // Math.max(NaN, x) is NaN and Math.max(Infinity, x) is Infinity — either would
  // stop the device pulling for good, so neither may be recorded.
  const start = { ...INITIAL_SYNC_STATE, lastSeq: 4 };
  assert.equal(recordPull(start, Infinity).lastSeq, 4);
  assert.equal(recordPull(start, NaN).lastSeq, 4);
  assert.equal(recordPush(start, Infinity).lastSeq, 4);
  assert.equal(recordPush(start, NaN).lastSeq, 4);
  // A real number still advances it.
  assert.equal(recordPull(start, 9).lastSeq, 9);
});
