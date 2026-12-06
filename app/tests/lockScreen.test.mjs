/* Allfold — the lock screen draws with no `AppProvider` above it.

   `useApp` throws outside the provider, and the gate puts the lock screen
   outside it on purpose: mounting the store against a sealed ledger would seed
   the sample over it. So `useT`, which every screen reads its text through, must
   not need the store — it falls back to the language preference, which stays
   readable before unlock.

   Getting this wrong made the app show "Something went wrong / useApp must be
   used inside AppProvider" the instant a passphrase was turned on: that was the
   first time the lock screen had ever been drawn. Reproduced in a browser by
   enabling a passphrase and reloading, then fixed.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { BOOTSTRAP_KEYS } from '../src/logic/secureStore.ts';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('nothing above the gate reads the app store', () => {
  for (const file of ['../App.tsx', '../src/screens/LockScreen.tsx', '../src/ui/useT.ts']) {
    const src = read(file);
    assert.equal(
      /\buseApp\s*\(/.test(src),
      false,
      `${file} calls useApp, and it renders with no provider above it`,
    );
  }
});

test('useT reads the store optionally and falls back to the stored language', () => {
  const src = read('../src/ui/useT.ts');
  assert.match(src, /useAppOrNull\(/);
  assert.match(src, /readChoice\(secure\.store, LANGUAGE_KEY/);
});

test('the language preference stays readable before unlock', () => {
  assert.ok(
    BOOTSTRAP_KEYS.includes('allfold.language'),
    'the lock screen cannot speak the user\'s language without it',
  );
});
