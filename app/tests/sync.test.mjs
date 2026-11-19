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
  sealBlob, toBase64, unlockVault, deriveKey, CIPHER_ALGORITHM, KDF_ALGORITHM,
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
  await assert.rejects(() => unlockVault(vault, 'password wrong'), /wrong passphrase/);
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
    await assert.rejects(() => sealBlob(dataKey, utf8('x'), bad), /baseSeq/);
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
  await assert.rejects(() => unlockVault(rewrapped, 'old passphrase'), /wrong passphrase/);
  // The point of re-wrapping rather than re-encrypting: the dataset is untouched.
  assert.equal(str(await openBlob(recovered, blob)), 'kept');
});

test('a short ciphertext is rejected before it reaches the cipher', async () => {
  const { dataKey } = await createVault('password one', FAST);
  // Shorter than a nonce: there is nothing to decrypt, and this must not be
  // allowed to look like an empty plaintext.
  await assert.rejects(() => openBlob(dataKey, { ciphertext: toBase64(randomBytes(8)), baseSeq: 1 }), /too short/);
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
