/* Allfold — service worker tests.

   The worker is plain JS in `public/` and the app is TypeScript in `src/`, so
   the two cannot import from each other. They still have to agree on three
   things or the background refresh silently does nothing: the cache name, the
   cache entry URL, and the sync tag. These tests read both sources and pin that
   agreement, and pin the rule that the worker stores the raw feed body rather
   than duplicating the rate inversion — the riskiest logic in the app, which
   must live in exactly one place.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  RATES_CACHE_NAME, RATES_CACHE_URL, RATES_SYNC_TAG, RATES_ENDPOINT,
} from '../src/logic/rates.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sw = readFileSync(join(here, '..', 'public', 'sw.js'), 'utf8');
const html = readFileSync(join(here, '..', 'public', 'index.html'), 'utf8');

/** The value of a `const NAME = '...'` in the worker source. */
function swConst(name) {
  const m = sw.match(new RegExp(`const ${name} = '([^']*)'`));
  return m ? m[1] : null;
}

test('the worker and the app agree on the shared rates cache name', () => {
  assert.equal(swConst('RATES_CACHE'), RATES_CACHE_NAME);
});

test('the worker and the app agree on the cache entry URL', () => {
  assert.equal(swConst('RATES_CACHE_URL'), RATES_CACHE_URL);
});

test('the worker and the app agree on the sync tag', () => {
  assert.equal(swConst('RATES_SYNC_TAG'), RATES_SYNC_TAG);
});

test('the worker fetches the same endpoint the app does', () => {
  assert.equal(swConst('RATES_ENDPOINT'), RATES_ENDPOINT);
});

test('the page registers the same sync tag the worker listens for', () => {
  // The tag is written as a string literal in the inline script; a rename on one
  // side and not the other would leave the refresh registered but never handled.
  assert.match(html, new RegExp(`periodicSync\\.register\\('${RATES_SYNC_TAG}'`));
});

test('the worker handles the sync tag it is registered for', () => {
  assert.match(sw, /addEventListener\('periodicsync'/);
  assert.match(sw, /event\.tag !== RATES_SYNC_TAG/);
});

test('the worker does not duplicate the rate inversion', () => {
  // It must store the raw feed body and let the app normalise it. Any sign of
  // the GBP leg arithmetic here means the direction logic has been copied into a
  // second place, where it can drift out of step with rates.ts.
  assert.doesNotMatch(sw, /gbpPerUnit/);
  assert.doesNotMatch(sw, /rates\.GBP/);
  assert.match(sw, /response\.text\(\)/, 'the worker stores the body, unparsed');
});

test('the page drops the Switch transition under reduced motion', () => {
  // The app's own transitions read useReducedMotion and are dropped in JS, but
  // the Switch is react-native-web's, with a hard-coded 0.1s CSS transition that
  // JS cannot reach. The page's media query is the only thing that stops it
  // animating when the user has asked for reduced motion, so pin that it is
  // there and gated on the preference — a rename or a deletion silently
  // reintroduces the one animation that ignores the setting.
  assert.match(html, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(html, /:has\(> \[role='switch'\]\)\s*>\s*div/);
  assert.match(html, /transition-duration:\s*0s\s*!important/);
});
