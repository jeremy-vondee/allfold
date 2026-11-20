/* What a wipe leaves behind.

   A wipe is destructive and irreversible, and the browser found two ways to get
   it wrong that a unit test can pin: the ledger must be left *readable and
   empty* (not absent, which reseeds the sample), and the vault must be gone so
   nothing can open what was erased.

   The whole sequence is exercised here against a real `secureStore` over a
   memory backend — the same objects `SecurityProvider` wires together. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { memoryStore } from '../src/logic/storage.ts';
import { secureStore, VAULT_KEY } from '../src/logic/secureStore.ts';
import { createVault } from '../src/logic/vault.ts';
import { loadData, startEmpty, DATA_KEY } from '../src/logic/store.ts';
import {
  DIAGNOSTICS_KEY, attachDiagnosticsStore, clearDiagnostics, diagnosticEntries, logDiagnostic,
} from '../src/logic/diagnostics.ts';

const PASS = 'correct horse battery staple';
const FAST = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };

/** The state a wipe must leave: no vault, and a ledger that reads as a valid
    empty one rather than as "nothing stored". */
function wipe(inner, secure) {
  inner.remove(VAULT_KEY);
  secure.lock();
  startEmpty(inner);
  clearDiagnostics();
}

async function withVault() {
  const inner = memoryStore();
  const secure = secureStore(inner, [DATA_KEY]);
  const { vault } = await createVault(PASS, FAST);
  inner.set(VAULT_KEY, JSON.stringify(vault));
  await secure.unlock(PASS);
  return { inner, secure };
}

test('a wipe leaves no vault and no way to unlock', async () => {
  const { inner, secure } = await withVault();
  assert.equal(secure.hasVault(), true);

  wipe(inner, secure);

  assert.equal(secure.hasVault(), false, 'the vault record is gone');
  assert.equal(inner.get(VAULT_KEY), null);
});

test('a wiped ledger reads back as empty, not as a first run', async () => {
  // The bug this pins: deleting the dataset makes `loadData` seed the sample,
  // so the app came back showing £21,544 of demo money after "erasing" it.
  const { inner, secure } = await withVault();
  secure.store.set(DATA_KEY, JSON.stringify({ wallets: [{ id: 'w1', name: 'Monzo' }] }));
  await secure.flush();

  wipe(inner, secure);

  const loaded = loadData(inner, 'GBP');
  assert.equal(loaded.seeded, false, 'not a first run, so the sample is not written');
  assert.deepEqual(loaded.data.wallets, [], 'no wallets survive');
  assert.deepEqual(loaded.data.accounts, []);
  assert.deepEqual(loaded.data.transactions, []);
});

test('the wiped ledger is stored in the clear, so it can be read with no key', async () => {
  // Writing the empty ledger *through* the secure store while unlocked sealed
  // it; removing the vault afterwards then left ciphertext nothing could open,
  // which read as corrupt and reseeded the sample.
  const { inner, secure } = await withVault();

  wipe(inner, secure);

  const raw = inner.get(DATA_KEY);
  assert.ok(raw !== null, 'a dataset is written, not removed');
  assert.ok(!raw.startsWith('enc.v1:'), 'and it is not sealed — there is no key any more');
  assert.doesNotThrow(() => JSON.parse(raw), 'and it parses without a passphrase');
});

test('the vault is removed before the ledger is written', async () => {
  // Order, stated as a property: after a wipe the two facts must both hold. If
  // the ledger were written first it would be sealed, and the parse above fails.
  const { inner, secure } = await withVault();
  wipe(inner, secure);
  assert.equal(secure.isLocked(), false, 'nothing left to be locked');
  const loaded = loadData(inner, 'GBP');
  assert.equal(loaded.seeded, false);
});

test('the wipe announces itself in the app, not on the lock screen', () => {
  // The wipe *unlocks* the app, so the lock screen is unmounted by the time the
  // message would be drawn there — a message left on `error` is never seen, and
  // the user is left with an empty ledger and no explanation. This scans the
  // source so the notice cannot be quietly moved back onto the lock screen.
  const security = readFileSync(new URL('../src/state/Security.tsx', import.meta.url), 'utf8');
  const root = readFileSync(new URL('../src/ui/Root.tsx', import.meta.url), 'utf8');

  assert.match(security, /setWiped\(true\)/, 'the wipe raises a notice');
  assert.doesNotMatch(
    security.slice(security.indexOf('const wipe = useCallback')),
    /setError\('The ledger was erased/,
    'and not an `error`, which only the lock screen renders',
  );
  assert.match(root, /<WipedBanner \/>/, 'the app frame draws it');
});

test('the notice says what happened, why, and what to do next', () => {
  // A blank app with no word of explanation reads as a bug. The wording is
  // asserted because it is the whole point of the notice.
  const components = readFileSync(new URL('../src/ui/components.tsx', import.meta.url), 'utf8');
  const banner = components.slice(components.indexOf('export function WipedBanner'));
  const body = banner.slice(0, banner.indexOf('\n}\n'));
  assert.match(body, /Ledger erased/, 'names the event');
  assert.match(body, /Too many wrong passphrases/, 'says why');
  assert.match(body, /Restore a backup/, 'says what to do next');
});

test('a wipe takes the diagnostics log with it', async () => {
  // The log records what the previous session did, including the failures that
  // led to the wipe. Leaving it behind would keep a trace of the ledger the wipe
  // exists to destroy.
  const { inner, secure } = await withVault();
  attachDiagnosticsStore(inner);
  logDiagnostic('vault', 'too many wrong passphrases');
  assert.equal(diagnosticEntries().length, 1, 'it was recorded');

  wipe(inner, secure);

  assert.deepEqual(diagnosticEntries(), [], 'the log is empty in memory');
  assert.deepEqual(JSON.parse(inner.get(DIAGNOSTICS_KEY)), [], 'and empty on disk');
});
