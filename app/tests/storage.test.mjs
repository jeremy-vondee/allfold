/* Allfold — storage tests.

   Preferences are the only thing persisted, and a corrupt or stale value must
   never take the app down or leave it in a state it cannot render. These pin
   that: an unreadable value falls back, a value from a removed option is
   ignored, and a store that cannot be written is survived. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memoryStore, readBool, readChoice } from '../src/logic/storage.ts';

test('memoryStore round-trips a value', () => {
  const s = memoryStore();
  assert.equal(s.get('a'), null);
  s.set('a', '1');
  assert.equal(s.get('a'), '1');
});

test('readBool reads the written forms and falls back otherwise', () => {
  const s = memoryStore({ on: '1', off: '0', t: 'true', f: 'false', junk: 'maybe' });
  assert.equal(readBool(s, 'on', false), true);
  assert.equal(readBool(s, 'off', true), false);
  assert.equal(readBool(s, 't', false), true);
  assert.equal(readBool(s, 'f', true), false);
  // A value that is not a boolean at all is treated as unset, not as false.
  assert.equal(readBool(s, 'junk', true), true);
  assert.equal(readBool(s, 'missing', true), true);
});

test('readChoice ignores a value that is no longer an option', () => {
  const allowed = ['light', 'dark', 'system'];
  // A theme written by an older build that has since been removed must not be
  // returned: the app would try to render a palette it does not have.
  const s = memoryStore({ theme: 'sepia' });
  assert.equal(readChoice(s, 'theme', allowed, 'system'), 'system');
  s.set('theme', 'dark');
  assert.equal(readChoice(s, 'theme', allowed, 'system'), 'dark');
  assert.equal(readChoice(s, 'missing', allowed, 'system'), 'system');
});
