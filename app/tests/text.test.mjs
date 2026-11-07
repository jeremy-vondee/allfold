import test from 'node:test';
import assert from 'node:assert/strict';

import { capitalise } from '../src/logic/text.ts';

/* ---------------- first-letter capitalisation ---------------- */

test('capitalise raises the first letter and leaves the rest alone', () => {
  assert.equal(capitalise('hello'), 'Hello');
  assert.equal(capitalise('hello world'), 'Hello world');
  assert.equal(capitalise('VUSA'), 'VUSA');
  // A deliberate lower case later in the string survives.
  assert.equal(capitalise('mAcBook'), 'MAcBook');
});

test('capitalise skips leading non-letters', () => {
  assert.equal(capitalise('  hello'), '  Hello');
  assert.equal(capitalise("'a boat'"), "'A boat'");
  assert.equal(capitalise('123abc'), '123Abc');
});

test('capitalise leaves a letterless string unchanged', () => {
  assert.equal(capitalise(''), '');
  assert.equal(capitalise('123'), '123');
  assert.equal(capitalise('🏦'), '🏦');
});

/* The field runs this over the whole accumulated value on every keystroke, so
   the rule has to survive being applied repeatedly. The old version uppercased
   the first *lowercase* letter, which raised a fresh one each key and turned
   "Investments" into "INVESTMENTS". */
test('capitalise is idempotent across keystrokes', () => {
  let typed = '';
  for (const ch of 'Investments') {
    typed = capitalise(typed + ch);
  }
  assert.equal(typed, 'Investments');

  // And applying it again to an already-capitalised value changes nothing.
  assert.equal(capitalise(capitalise('Investments')), 'Investments');
});
