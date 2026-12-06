/* The encrypted store seam, tested with the real vault primitives.

   `secureStore.ts` is pure — it wraps any `KeyValueStore` — so this runs the
   actual AES-GCM path with no browser and no device, using `memoryStore` as the
   backend. KDF cost is lowered through the vault's own override so each case
   does not pay ~2s; the production path is unchanged. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memoryStore } from '../src/logic/storage.ts';
import {
  BOOTSTRAP_KEYS, isSealed, openValue, sealValue, secureStore, SEALED_PREFIX, VAULT_KEY,
} from '../src/logic/secureStore.ts';
import { createVault } from '../src/logic/vault.ts';

const DATA = 'allfold.data.v1';
const PASS = 'correct horse battery staple';
const FAST = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };

/** A secure store over a fresh in-memory backend, with the cheap KDF patched in
    by pre-creating the vault. */
async function opened(sealed = [DATA]) {
  const inner = memoryStore();
  const s = secureStore(inner, sealed);
  // Create the vault with cheap params, then unlock through the public path.
  const { vault } = await createVault(PASS, FAST);
  inner.set(VAULT_KEY, JSON.stringify(vault));
  await s.unlock(PASS);
  return { s, inner };
}

test('a sealed value round-trips through the store', async () => {
  const { s } = await opened();
  s.store.set(DATA, '{"version":1,"wallets":[]}');
  await s.flush();
  assert.equal(s.store.get(DATA), '{"version":1,"wallets":[]}');
});

test('what the backend holds is ciphertext, not the ledger', async () => {
  const { s, inner } = await opened();
  const ledger = '{"version":1,"wallets":[{"name":"Monzo","balanceMinor":12345}]}';
  s.store.set(DATA, ledger);
  await s.flush();
  const onDisk = inner.get(DATA);
  assert.ok(onDisk.startsWith(SEALED_PREFIX), 'the value is marked as sealed');
  assert.ok(!onDisk.includes('Monzo'), 'the wallet name is not in the stored bytes');
  assert.ok(!onDisk.includes('12345'), 'the figure is not in the stored bytes');
  assert.ok(isSealed(onDisk));
});

test('a sealed value is unreadable while locked, and reads as null', async () => {
  const { s } = await opened();
  s.store.set(DATA, '{"version":1}');
  await s.flush();
  s.lock();
  assert.equal(s.isLocked(), true);
  assert.equal(s.store.get(DATA), null);
});

test('unlocking again returns the same ledger', async () => {
  const { s } = await opened();
  s.store.set(DATA, '{"version":1,"n":7}');
  await s.flush();
  s.lock();
  await s.unlock(PASS);
  assert.equal(s.store.get(DATA), '{"version":1,"n":7}');
});

test('a wrong passphrase is refused and leaves the store locked', async () => {
  const { s } = await opened();
  s.store.set(DATA, '{"version":1}');
  await s.flush();
  s.lock();
  await assert.rejects(() => s.unlock('wrong passphrase'), /passphrase is not correct/i);
  assert.equal(s.isLocked(), true);
  assert.equal(s.store.get(DATA), null);
});

test('a tampered sealed value is refused rather than decrypted', async () => {
  const { s, inner } = await opened();
  s.store.set(DATA, '{"version":1,"n":1}');
  await s.flush();
  const sealed = inner.get(DATA);
  const bytes = Buffer.from(sealed.slice(SEALED_PREFIX.length), 'base64');
  bytes[bytes.length - 1] ^= 0xff;
  inner.set(DATA, SEALED_PREFIX + bytes.toString('base64'));
  s.lock();
  await assert.rejects(() => s.unlock(PASS));
});

test('bootstrap keys stay readable, so a lock screen can be drawn', async () => {
  const { s, inner } = await opened();
  for (const k of BOOTSTRAP_KEYS) {
    s.store.set(k, 'plain-value');
  }
  await s.flush();
  // Written straight through, not sealed.
  assert.equal(inner.get(BOOTSTRAP_KEYS[0]), 'plain-value');
  s.lock();
  // And still readable while locked — which is the whole point.
  assert.equal(s.store.get(BOOTSTRAP_KEYS[0]), 'plain-value');
});

test('a sealed value that lost its seal under a vault is refused, not served', async () => {
  // `setup` seals the legacy plaintext in the same step that writes the vault, so
  // once a vault exists no genuine value is unprefixed. One that is has had its
  // seal stripped, and serving it would let whoever stripped it choose the
  // ledger — which the next save would then seal as authentic. The migration is
  // therefore gated on there being no vault; under one, it is a tamper.
  const inner = memoryStore();
  const s = secureStore(inner, [DATA]);
  const { vault } = await createVault(PASS, FAST);
  inner.set(VAULT_KEY, JSON.stringify(vault));
  inner.set(DATA, '{"version":1,"forged":true}');
  await assert.rejects(() => s.unlock(PASS), /changed outside Allfold/);
  // And nothing was served into the cache on the way out.
  assert.equal(s.store.get(DATA), null);
});

test('a legacy value is sealed by setup, so the migration path needs no lazy read', async () => {
  const inner = memoryStore();
  const s = secureStore(inner, [DATA]);
  // No vault yet: this is the state an existing install upgrades from.
  inner.set(DATA, '{"version":1,"legacy":true}');
  await s.setup(PASS);
  // Sealed at once, not on the next save.
  assert.ok(isSealed(inner.get(DATA)));
  // And it reads back through the key that was just set.
  assert.equal(s.store.get(DATA), '{"version":1,"legacy":true}');
});

test('writing a sealed value while locked is refused, not silently dropped', async () => {
  const { s } = await opened();
  s.lock();
  assert.throws(() => s.store.set(DATA, '{}'), /Unlock the app first/);
});

test('hasVault tells a fresh device from one with a passphrase', async () => {
  const inner = memoryStore();
  const s = secureStore(inner, [DATA]);
  assert.equal(s.hasVault(), false);
  const { vault } = await createVault(PASS, FAST);
  inner.set(VAULT_KEY, JSON.stringify(vault));
  assert.equal(s.hasVault(), true);
});

test('sealValue and openValue are inverses, and a wrong key fails', async () => {
  const { dataKey } = await createVault(PASS, FAST);
  const { dataKey: other } = await createVault(PASS, FAST);
  const sealed = await sealValue(dataKey, 'hello');
  assert.equal(await openValue(dataKey, sealed), 'hello');
  await assert.rejects(() => openValue(other, sealed));
});

test('the vault record itself is not sealed, or unlock could not read it', async () => {
  const { s, inner } = await opened();
  const raw = inner.get(VAULT_KEY);
  assert.ok(raw, 'the vault is stored');
  assert.equal(isSealed(raw), false);
  assert.ok(JSON.parse(raw).kdfParams, 'it carries the KDF parameters');
});

test('setting up a passphrase seals the data that is already stored, at once', async () => {
  const inner = memoryStore();
  const s = secureStore(inner, [DATA]);
  // An existing install: plaintext ledger, no vault.
  inner.set(DATA, '{"version":1,"wallets":[{"name":"Monzo"}]}');
  await s.setup(PASS);
  // No save has happened since; the value must already be ciphertext.
  const onDisk = inner.get(DATA);
  assert.ok(isSealed(onDisk), 'the existing ledger is sealed by setup itself');
  assert.ok(!onDisk.includes('Monzo'));
  // And it still reads correctly afterwards.
  assert.equal(s.store.get(DATA), '{"version":1,"wallets":[{"name":"Monzo"}]}');
});

test('with no passphrase set, everything passes straight through as plaintext', async () => {
  // The state every existing user is in. Sealing nothing must not make the
  // ledger unreadable, or the app would treat it as absent and seed demo data
  // over real records.
  const inner = memoryStore();
  const s = secureStore(inner, [DATA]);
  assert.equal(s.hasVault(), false);
  assert.equal(s.isLocked(), false);
  inner.set(DATA, '{"version":1,"wallets":[{"name":"Monzo"}]}');
  assert.equal(s.store.get(DATA), '{"version":1,"wallets":[{"name":"Monzo"}]}');
  // And a write goes through in the clear, exactly as before.
  s.store.set(DATA, '{"version":1,"wallets":[]}');
  assert.equal(inner.get(DATA), '{"version":1,"wallets":[]}');
});

test('remove drops the stored value and the decrypted copy together', async () => {
  // A wipe that clears the disk but leaves the plaintext in memory is not a
  // wipe: `get` would keep answering from the cache and the app would carry on
  // showing a ledger that is supposedly gone.
  const { s, inner } = await opened();
  s.store.set(DATA, '{"version":1,"wallets":[{"name":"Monzo"}]}');
  // Sealing is queued, so wait for the write to land before looking at disk.
  await s.flush();
  assert.ok(inner.get(DATA).startsWith(SEALED_PREFIX), 'stored sealed');
  assert.ok(s.store.get(DATA).includes('Monzo'), 'readable while unlocked');

  s.store.remove(DATA);

  assert.equal(inner.get(DATA), null, 'nothing left on disk');
  assert.equal(s.store.get(DATA), null, 'nothing left in memory either');
});

test('remove on a key with no vault passes through to the backend', async () => {
  // The unencrypted case: removing must work the same, or a wipe on a device
  // with no passphrase would leave the ledger in place.
  const inner = memoryStore({ [DATA]: 'plain' });
  const s = secureStore(inner, [DATA]);
  s.store.remove(DATA);
  assert.equal(inner.get(DATA), null);
});

/* --------------------------------- the keystore key and a passphrase together -- */

/** A keystore with one slot, standing in for the phone's. */
function fakeDevice() {
  let stored = null;
  return {
    load: async () => stored,
    save: async (value) => { stored = value; },
    erase: async () => { stored = null; },
  };
}

const LEDGER = '{"version":1,"wallets":[{"name":"Monzo"}]}';

test('a passphrase set over a keystore-sealed ledger still opens it', async () => {
  // The phone's state when the passphrase was turned on: the ledger was already
  // sealed under the keystore key, and `setup` sealed only *plain* values — so
  // the ciphertext stayed under the old key while the vault held the new one,
  // and the next unlock decrypted with the wrong key and said "This data is
  // damaged". That is the report this pins.
  const inner = memoryStore();
  const s = secureStore(inner, [DATA], fakeDevice());
  // The launch sequence: open the keystore key, or make one on the first run.
  if (!(await s.openDevice())) await s.enableDevice();
  s.store.set(DATA, LEDGER);
  await s.flush();
  const underDeviceKey = inner.get(DATA);
  assert.ok(isSealed(underDeviceKey), 'sealed under the keystore key');

  await s.setup(PASS, FAST);
  await s.flush();
  assert.notEqual(inner.get(DATA), underDeviceKey, 're-sealed under the passphrase key');

  s.lock();
  await s.unlock(PASS);
  assert.equal(s.store.get(DATA), LEDGER);
});

test('a ledger an older build left under the keystore key is adopted, not called damaged', async () => {
  // A phone that already has the bug: the vault exists, the ciphertext is still
  // under the keystore key. The passphrase is proven by unwrapping the vault, so
  // the keystore key is used once to move the ledger under it — otherwise a
  // recoverable ledger reads as destroyed.
  const inner = memoryStore();
  const device = fakeDevice();
  const s = secureStore(inner, [DATA], device);
  if (!(await s.openDevice())) await s.enableDevice();
  s.store.set(DATA, LEDGER);
  await s.flush();
  s.lock();

  const { vault } = await createVault(PASS, FAST);
  inner.set(VAULT_KEY, JSON.stringify(vault));

  await s.unlock(PASS);
  assert.equal(s.store.get(DATA), LEDGER);

  // Fixed for good: with the keystore key gone the passphrase alone still opens it.
  s.lock();
  await device.erase();
  await s.unlock(PASS);
  assert.equal(s.store.get(DATA), LEDGER);
});
