/* Allfold — encrypting the ledger by default, with a key from the device keystore.

   Encryption used to need a passphrase, so a normal install stored the ledger in
   the clear. Now a device seals it with a 32-byte key kept in the OS keystore,
   and nobody is asked anything. These tests drive that path against a fake
   keystore (`DeviceKeyVault`) the same way `ratesDb` and `storageDb` are tested,
   because no browser test can reach a keystore and the phone is where it matters.

   The dangerous cases are all about *not* mistaking a sealed ledger for no
   ledger: `loadData` reads an absent dataset as a first run and writes the sample
   back, so any path that answers `null` for a ledger it simply cannot open turns
   "your records" into "£21,544 of demo money". Four of these tests exist for that
   one mistake.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEVICE_KEY_BYTES, DEVICE_KEY_NAME, formatDeviceKey, newDeviceKey, parseDeviceKey,
} from '../src/logic/deviceKey.ts';
import { SEALED_PREFIX, secureStore, sealValue, openValue } from '../src/logic/secureStore.ts';
import { DATA_KEY } from '../src/logic/store.ts';

/** A keystore that lives in a Map, and can be told to forget. */
function fakeVault(seed) {
  const entries = new Map();
  if (seed) entries.set(DEVICE_KEY_NAME, seed);
  return {
    entries,
    load: async () => entries.get(DEVICE_KEY_NAME) ?? null,
    save: async (text) => { entries.set(DEVICE_KEY_NAME, text); },
    erase: async () => { entries.delete(DEVICE_KEY_NAME); },
  };
}

function fakeStore(seed = {}) {
  const map = new Map(Object.entries(seed));
  const kv = {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => { map.set(k, v); },
    remove: (k) => { map.delete(k); },
  };
  return { map, kv };
}

const LEDGER = JSON.stringify({ version: 1, wallets: [{ id: 'w1', name: 'Main' }] });

test('a key round-trips through its text form, and anything else is refused', () => {
  const key = newDeviceKey();
  assert.equal(key.length, DEVICE_KEY_BYTES);
  assert.deepEqual(parseDeviceKey(formatDeviceKey(key)), key);
  // A truncated key would fail every decrypt; treating it as usable turns a
  // keystore problem into an unreadable ledger with a confusing message.
  assert.equal(parseDeviceKey(formatDeviceKey(key).slice(0, 20)), null);
  assert.equal(parseDeviceKey('not base64 at all !!!'), null);
  assert.equal(parseDeviceKey(null), null);
  assert.throws(() => formatDeviceKey(new Uint8Array(5)));
});

test('the first run makes a key and leaves no plaintext behind', async () => {
  const vault = fakeVault();
  const { map, kv } = fakeStore({ [DATA_KEY]: LEDGER });
  const secure = secureStore(kv, [DATA_KEY], vault);

  assert.equal(await secure.openDevice(), false, 'a first run has no key yet');
  await secure.enableDevice();

  assert.ok(vault.entries.has(DEVICE_KEY_NAME), 'the key is in the keystore, not the store');
  assert.ok(map.get(DATA_KEY)?.startsWith(SEALED_PREFIX), 'the ledger is ciphertext');
  assert.ok(!map.get(DATA_KEY)?.includes('Main'), 'and nothing of the ledger is readable in it');
  assert.equal(secure.store.get(DATA_KEY), LEDGER, 'the app still reads its own ledger');
  assert.equal(secure.isLocked(), false);
});

test('a later launch opens with the stored key and asks nothing', async () => {
  const vault = fakeVault();
  const { kv } = fakeStore({ [DATA_KEY]: LEDGER });
  const first = secureStore(kv, [DATA_KEY], vault);
  await first.enableDevice();

  const second = secureStore(kv, [DATA_KEY], vault);
  assert.equal(await second.openDevice(), true);
  assert.equal(second.store.get(DATA_KEY), LEDGER);
});

test('a save is sealed, and a fresh launch reads it back', async () => {
  const vault = fakeVault();
  const { map, kv } = fakeStore();
  const first = secureStore(kv, [DATA_KEY], vault);
  await first.enableDevice();
  first.store.set(DATA_KEY, LEDGER);
  await first.flush();

  assert.ok(map.get(DATA_KEY)?.startsWith(SEALED_PREFIX));
  const second = secureStore(kv, [DATA_KEY], vault);
  await second.openDevice();
  assert.equal(second.store.get(DATA_KEY), LEDGER);
});

test('a sealed ledger whose key is gone is refused, never replaced by the sample', async () => {
  const vault = fakeVault();
  const { map, kv } = fakeStore({ [DATA_KEY]: LEDGER });
  await secureStore(kv, [DATA_KEY], vault).enableDevice();

  vault.entries.clear();
  const next = secureStore(kv, [DATA_KEY], vault);
  assert.equal(await next.openDevice(), false);
  await assert.rejects(() => next.enableDevice(), /no longer has/);
  // The ciphertext is untouched: whatever happens next, it is not overwritten
  // with demo data.
  assert.ok(map.get(DATA_KEY)?.startsWith(SEALED_PREFIX));
  assert.equal(next.store.get(DATA_KEY), null, 'nothing is readable, so nothing is seeded from it');
});

test('a value stripped of its seal is refused rather than trusted', async () => {
  const vault = fakeVault();
  const { map, kv } = fakeStore({ [DATA_KEY]: LEDGER });
  await secureStore(kv, [DATA_KEY], vault).enableDevice();

  // Someone rewrites the row as plain text, choosing the ledger the app will
  // then seal as authentic.
  map.set(DATA_KEY, JSON.stringify({ version: 1, wallets: [] }));
  const next = secureStore(kv, [DATA_KEY], vault);
  await assert.rejects(() => next.openDevice(), /changed outside Allfold/);
});

test('rekeying forgets the old key, so the old ciphertext is unopenable', async () => {
  const vault = fakeVault();
  const { map, kv } = fakeStore({ [DATA_KEY]: LEDGER });
  const secure = secureStore(kv, [DATA_KEY], vault);
  await secure.enableDevice();

  const oldKey = parseDeviceKey(vault.entries.get(DEVICE_KEY_NAME));
  const oldCipher = map.get(DATA_KEY);

  secure.store.set(DATA_KEY, '[]');
  await secure.flush();
  await secure.rekey();

  const newKey = parseDeviceKey(vault.entries.get(DEVICE_KEY_NAME));
  assert.notDeepEqual(newKey, oldKey, 'a wipe makes a new key');
  await assert.rejects(() => openValue(newKey, oldCipher), 'the previous ciphertext does not open');
  assert.equal(secure.store.get(DATA_KEY), '[]', 'what is in the store now is readable');
});

test('a device with no keystore is not sealed, and not called encrypted', () => {
  const { kv } = fakeStore({ [DATA_KEY]: LEDGER });
  const secure = secureStore(kv, [DATA_KEY], null);
  assert.equal(secure.hasDeviceKey(), false);
  assert.equal(secure.isSealing(), false);
  assert.equal(secure.store.get(DATA_KEY), LEDGER, 'the web keeps reading its own plaintext');
});

test('the two implementations agree, so a backup moves between them', async (t) => {
  // WebCrypto is what the web and the tests use; the pure-JS cipher is what a
  // phone uses. A value sealed by one must open with the other, or a backup
  // taken on a phone would not restore in a browser.
  //
  // This is the one test that needs a package, and CI's Test job installs
  // nothing on purpose (so a registry cannot change a result). It therefore
  // skips where the package is absent and runs in the Typecheck job, which does
  // `npm ci` — see .github/workflows/ci.yml.
  let gcm;
  try {
    ({ gcm } = await import('@noble/ciphers/aes.js'));
  } catch {
    t.skip('needs @noble/ciphers — run where dependencies are installed');
    return;
  }
  const key = newDeviceKey();
  const sealed = await sealValue(key, LEDGER);
  const noble = gcm(
    key,
    Uint8Array.from(atob(sealed.slice(SEALED_PREFIX.length)), (c) => c.charCodeAt(0)).subarray(0, 12),
  );
  const raw = Uint8Array.from(atob(sealed.slice(SEALED_PREFIX.length)), (c) => c.charCodeAt(0));
  assert.equal(new TextDecoder().decode(noble.decrypt(raw.subarray(12))), LEDGER);
  assert.equal(await openValue(key, sealed), LEDGER);
});
