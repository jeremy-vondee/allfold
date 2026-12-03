/* Allfold — the device must be able to make random bytes.

   On the phone the app said "This device cannot make secure random numbers, so
   your data cannot be encrypted" — while the cipher that needed those bytes (the
   pure-JS AES-GCM fallback in `vault.ts`) was there and working. Hermes has no
   `crypto` global, and the `.native.ts` split written for it never ran because
   `vault.ts` imports `'./random.ts'` with the extension, which pins Metro to the
   web file.

   The fix is a polyfill installed at the entry point, before anything reaches
   the store, so it cannot depend on how a module is imported. These are source
   scans: the native path cannot run under `node --test`, so what is pinned is
   that the wiring exists and is in the right order. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the entry point installs the crypto polyfill before the app is imported', () => {
  const entry = read('index.js');
  const poly = entry.indexOf("import './src/polyfills'");
  const app = entry.indexOf("require('./App')");
  assert.ok(poly > -1, 'index.js must import ./src/polyfills');
  assert.ok(app > -1, 'index.js must still import the app');
  assert.ok(poly < app, 'the polyfill must be installed before the app module is evaluated');
});

test('the native polyfill fills crypto.getRandomValues from the OS, not Math.random', () => {
  const native = read('src/polyfills.native.ts');
  assert.match(native, /from 'expo-crypto'/, 'expo-crypto is the OS CSPRNG');
  assert.match(native, /getRandomBytes/, 'the bytes come from expo-crypto');
  assert.match(native, /crypto\.getRandomValues\s*=/, 'it installs itself as the global');
  assert.doesNotMatch(native, /Math\.random/, 'a predictable nonce breaks AES-GCM completely');
});

test('the web half is a no-op, so the browser keeps WebCrypto', () => {
  const web = read('src/polyfills.ts');
  assert.doesNotMatch(web, /getRandomBytes|Math\.random/);
});

test('no platform-split random module is left to be silently bypassed', () => {
  // The trap: a `.native.ts` twin that an explicit `.ts` import never reaches.
  assert.throws(() => read('src/logic/random.native.ts'));
});

test('the shared random source still refuses rather than guessing', () => {
  const shared = read('src/logic/random.ts').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(shared, /Math\.random/);
  assert.match(shared, /cannot make secure random numbers/);
});
