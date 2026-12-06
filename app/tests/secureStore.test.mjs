/* The encrypted store seam, tested with the real crypto.

   `secureStore.ts` is pure — it wraps any `KeyValueStore` — so this runs the
   actual AES-GCM path with no browser and no device, using `memoryStore` as the
   backend and a fake keystore for the key.

   The launch sequence is `openDevice()` then, on a first run, `enableDevice()`:
   `openDevice` only *opens* an existing key and returns false when there is none.
   That pair is what `SecurityProvider` runs, so the tests run it too. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memoryStore } from '../src/logic/storage.ts';
import {
  BOOTSTRAP_KEYS, isSealed, openValue, sealValue, secureStore, SEALED_PREFIX,
} from '../src/logic/secureStore.ts';
import { createVault } from '../src/logic/vault.ts';

const DATA = 'allfold.data.v1';
const LEDGER = '{"version":1,"wallets":[{"name":"Monzo","balanceMinor":12345}]}';

/** A keystore with one slot, standing in for the phone's. */
function fakeDevice() {
  let stored = null;
  return {
    load: async () => stored,
    save: async (value) => { stored = value; },
    erase: async () => { stored = null; },
  };
}

/** A secure store over a fresh in-memory backend, key opened. */
async function opened(sealed = [DATA], device = fakeDevice()) {
  const inner = memoryStore();
  const s = secureStore(inner, sealed, device);
  if (!(await s.openDevice())) await s.enableDevice();
  return { s, inner, device };
}

test('a sealed value round-trips through the store', async () => {
  const { s } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();
  assert.equal(s.store.get(DATA), LEDGER);
});

test('what the backend holds is ciphertext, not the ledger', async () => {
  const { s, inner } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();
  const onDisk = inner.get(DATA);
  assert.ok(onDisk.startsWith(SEALED_PREFIX), 'the value is marked as sealed');
  assert.ok(!onDisk.includes('Monzo'), 'the wallet name is not in the stored bytes');
  assert.ok(!onDisk.includes('12345'), 'the figure is not in the stored bytes');
});

test('a sealed value is unreadable before the key is open, and reads as null', async () => {
  const { s, inner, device } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();

  // A relaunch: a fresh store over the same bytes, before `openDevice`.
  const next = secureStore(inner, [DATA], device);
  assert.equal(next.store.get(DATA), null);

  await next.openDevice();
  assert.equal(next.store.get(DATA), LEDGER);
});

test('the keystore key survives a relaunch', async () => {
  const { s, inner, device } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();

  const next = secureStore(inner, [DATA], device);
  assert.equal(await next.openDevice(), true, 'the existing key is opened, not replaced');
  assert.equal(next.store.get(DATA), LEDGER);
});

test('a tampered sealed value is refused rather than decrypted', async () => {
  const { s, inner, device } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();
  const raw = inner.get(DATA);
  // Flip a character in the middle of the ciphertext, past the prefix.
  const at = SEALED_PREFIX.length + 20;
  inner.set(DATA, raw.slice(0, at) + (raw[at] === 'A' ? 'B' : 'A') + raw.slice(at + 1));

  const next = secureStore(inner, [DATA], device);
  await assert.rejects(() => next.openDevice());
});

test('a preference outside the sealed set stays readable before the key is open', async () => {
  // `sealedKeys` is what gets sealed; `allfold.primary` is not in it, exactly as
  // in the app, so it is plain text and readable on the first frame.
  const { s, inner, device } = await opened([DATA]);
  s.store.set('allfold.primary', 'GBP');
  s.store.set(DATA, LEDGER);
  await s.flush();

  const next = secureStore(inner, [DATA], device);
  assert.equal(next.store.get('allfold.primary'), 'GBP');
  assert.equal(next.store.get(DATA), null);
});

test('the bootstrap list holds preferences only, never the ledger', () => {
  assert.equal(BOOTSTRAP_KEYS.includes(DATA), false);
  assert.ok(BOOTSTRAP_KEYS.includes('allfold.theme'));
  assert.ok(BOOTSTRAP_KEYS.includes('allfold.onboarded'));
});

test('a sealed value that lost its seal is refused, not served', async () => {
  const { s, inner, device } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();
  // Someone replaced the ciphertext with their own plain JSON.
  inner.set(DATA, '{"version":1,"wallets":[]}');

  const next = secureStore(inner, [DATA], device);
  await assert.rejects(() => next.openDevice(), /changed outside Allfold/);
});

test('a legacy plain value is sealed when the key is made, so the migration needs no lazy read', async () => {
  const inner = memoryStore();
  inner.set(DATA, LEDGER);
  const s = secureStore(inner, [DATA], fakeDevice());
  await s.enableDevice();
  assert.ok(isSealed(inner.get(DATA)), 'the plain value was sealed in the same step');
  assert.equal(s.store.get(DATA), LEDGER);
});

test('a keystore with no key but sealed data refuses to make a new one', async () => {
  const { s, inner } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();

  // The key is gone (a reinstall, a restored backup of the database only).
  const next = secureStore(inner, [DATA], fakeDevice());
  assert.equal(await next.openDevice(), false);
  await assert.rejects(() => next.enableDevice(), /no longer has/);
});

test('sealValue and openValue are inverses, and a wrong key fails', async () => {
  const { dataKey } = await createVault('a passphrase used only to make a key', {
    memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32,
  });
  const { dataKey: other } = await createVault('another passphrase, another key', {
    memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32,
  });
  const sealed = await sealValue(dataKey, LEDGER);
  assert.equal(await openValue(dataKey, sealed), LEDGER);
  // WebCrypto reports a failed tag as OperationError; the pure-JS fallback the
  // device uses words it. Either way it must not return the plaintext.
  await assert.rejects(() => openValue(other, sealed));
});

test('remove drops the stored value and the decrypted copy together', async () => {
  const { s, inner } = await opened();
  s.store.set(DATA, LEDGER);
  await s.flush();
  s.store.remove(DATA);
  assert.equal(inner.get(DATA), null);
  assert.equal(s.store.get(DATA), null, 'the cache must not answer after a remove');
});

test('remove on a key that is not sealed passes through to the backend', async () => {
  const { s, inner } = await opened([DATA, 'allfold.primary']);
  s.store.set('allfold.primary', 'GBP');
  s.store.remove('allfold.primary');
  assert.equal(inner.get('allfold.primary'), null);
});
