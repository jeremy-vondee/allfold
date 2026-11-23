/* Allfold — which field a refusal belongs to.

   A mutation refuses with a sentence and the editor shows it once, at the foot
   of the sheet. The user is left to work out which of a dozen boxes it means.
   `fieldFor` reads the field back out of the sentence so the box itself can go
   red with the reason under it.

   The guard that matters is the last test: every message the mutation layer can
   produce is read from the source and classified, so a new message that names no
   field — or one the table would mis-file — fails here rather than shipping as a
   red border on the wrong box.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { errorFor, fieldFor } from '../src/logic/fieldError.ts';

test('a name refusal marks the name field', () => {
  assert.equal(fieldFor('Give the wallet a name.'), 'name');
  assert.equal(fieldFor('Give the account a name.'), 'name');
  assert.equal(fieldFor('Give a name.'), null, 'the pattern needs a noun');
});

test('an amount refusal marks the amount field', () => {
  assert.equal(fieldFor('Enter an amount.'), 'amount');
  assert.equal(fieldFor('Enter an amount greater than zero.'), 'amount');
});

test('a specific message is not swallowed by a general one', () => {
  // Both are "enter a ...", so order in the table decides. A fee is a fee.
  assert.equal(fieldFor('Enter a valid fee.'), 'fee');
  assert.equal(fieldFor('Enter a valid conversion fee.'), 'fee');
  assert.equal(fieldFor('Enter a valid price.'), 'price');
  assert.equal(fieldFor('Enter a valid average price.'), 'price');
});

test('a date refusal marks the date field', () => {
  assert.equal(fieldFor('Pick a date for this entry.'), 'date');
  assert.equal(fieldFor('Pick the date of the rollover.'), 'date');
  assert.equal(fieldFor('That day is in the future — pick the day the money rolled over.'), 'date');
});

test('a refusal about a missing record marks nothing', () => {
  // The box is not wrong — the row is gone. A red border would point at
  // something the user cannot fix.
  for (const m of [
    'That account no longer exists.',
    'That wallet does not exist.',
    'That term has not matured yet.',
    'There is nothing left to roll over.',
  ]) {
    assert.equal(fieldFor(m), null, m);
  }
});

test('errorFor returns the message only for its own field', () => {
  const e = 'Give the wallet a name.';
  assert.equal(errorFor(e, 'name'), e);
  assert.equal(errorFor(e, 'amount'), undefined);
  assert.equal(errorFor(null, 'name'), undefined);
  assert.equal(errorFor(undefined, 'name'), undefined);
});

/* ------------------------------------------------ the whole message table --- */

/** Every literal the mutation layer refuses with. Read from the source so this
    cannot drift: a message added there is checked here. */
function refusalMessages() {
  const src = readFileSync(new URL('../src/logic/mutate.ts', import.meta.url), 'utf8');
  const out = new Set();
  for (const m of src.matchAll(/\bfail\(\s*'([^']+)'/g)) out.add(m[1]);
  for (const m of src.matchAll(/\bfail\(\s*`([^`]+)`/g)) out.add(m[1]);
  return [...out];
}

test('every imperative refusal names a field', () => {
  const messages = refusalMessages();
  assert.ok(messages.length > 50, `expected the refusal table, got ${messages.length}`);

  // A message that tells the user to enter, pick or give something is about a
  // box, so it must classify — otherwise the editor shows a sentence at the foot
  // of the sheet with no box marked. This is the guard: a new "Enter the …" that
  // the table does not know fails here.
  const imperative = messages.filter((m) => /^(Enter|Pick|Give)\b/.test(m));
  assert.ok(imperative.length > 10, `expected imperatives, got ${imperative.length}`);
  const unfiled = imperative.filter((m) => fieldFor(m) === null);
  assert.deepEqual(unfiled, [], 'these refusals tell the user to fix a box but mark none');
});

test('no refusal about a missing record marks a field', () => {
  for (const m of refusalMessages()) {
    if (/no longer exists|does not exist/.test(m)) {
      assert.equal(fieldFor(m), null, m);
    }
  }
});

test('a duplicate name marks the name field', () => {
  // A template message, so it does not read as imperative — but it is still
  // about the box the user just typed in.
  assert.equal(fieldFor('"Coffee" already exists.'), 'name');
  assert.equal(fieldFor('"Coffee" already exists under Food & Dining.'), 'name');
});

test('every message naming a duplicate classifies as a name', () => {
  for (const m of refusalMessages()) {
    if (/already exists/.test(m)) assert.equal(fieldFor(m), 'name', m);
  }
});
