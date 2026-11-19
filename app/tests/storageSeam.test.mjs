/* One store, one seam.

   `defaultStore()` opens a platform backend and, wrapped, becomes the *secure*
   store that holds the data key. Calling it a second time gives a second
   instance that holds no key, so a write through it is written in the clear —
   which is how the theme came to bypass sealing.

   There is exactly one place allowed to open the backend: `SecurityProvider`,
   which then shares it through `useSecureStore`. `AppProvider` and
   `ThemeProvider` take the store by prop or from that hook. This scans the
   source so a third caller cannot quietly reintroduce the split. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(join(dir, e.name))
      : e.name.endsWith('.tsx') || e.name.endsWith('.ts')
        ? [join(dir, e.name)]
        : [],
  );

/** Drop comments before scanning, so prose that *names* `defaultStore()` does not
    read as a call. Block comments and whole-line `//` comments only: a trailing
    `//` would need a real tokeniser, and a call is never written there. */
const stripComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('only SecurityProvider opens the platform backend', () => {
  const offenders = [];
  for (const file of [...files(join(app, 'src')), join(app, 'App.tsx')]) {
    const rel = file.replace(app + '/', '');
    // The seam's own definition, and the provider that is allowed to use it.
    if (rel === 'src/logic/storageRuntime.ts' || rel === 'src/logic/storageRuntime.native.ts') continue;
    if (rel === 'src/state/Security.tsx') continue;
    const text = stripComments(readFileSync(file, 'utf8'));
    if (/\bdefaultStore\s*\(/.test(text)) offenders.push(rel);
  }
  assert.deepEqual(offenders, [], `defaultStore() called outside SecurityProvider:\n${offenders.join('\n')}`);
});

test('ThemeProvider reads the store from the security seam, not the backend', () => {
  const text = stripComments(readFileSync(join(app, 'src/ui/ThemeProvider.tsx'), 'utf8'));
  assert.match(text, /useSecureStore/, 'ThemeProvider must take the shared secure store');
  assert.doesNotMatch(text, /\bdefaultStore\b/, 'ThemeProvider must not open its own backend');
});

test('App nests ThemeProvider inside SecurityProvider', () => {
  const text = readFileSync(join(app, 'App.tsx'), 'utf8');
  const securityAt = text.indexOf('<SecurityProvider>');
  const themeAt = text.indexOf('<ThemeProvider>');
  assert.ok(securityAt > -1 && themeAt > -1, 'both providers must be mounted');
  assert.ok(
    securityAt < themeAt,
    'ThemeProvider must be nested inside SecurityProvider, or useSecureStore has no value',
  );
});
