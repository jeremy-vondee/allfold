import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { capitalise, nameFromEmail, plural, sentenceCase } from '../src/logic/text.ts';

const here = dirname(fileURLToPath(import.meta.url));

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

/* ---------------- pluralising a count noun ---------------- */

test('plural returns the singular for one', () => {
  assert.equal(plural('transaction', 1), 'transaction');
  assert.equal(plural('category', 1), 'category');
});

test('plural applies the -ies, -es and -s rules', () => {
  assert.equal(plural('category', 2), 'categories');
  assert.equal(plural('transaction', 3), 'transactions');
  assert.equal(plural('box', 2), 'boxes');
  assert.equal(plural('match', 2), 'matches');
  // A vowel before the y keeps the y and takes a plain s.
  assert.equal(plural('day', 2), 'days');
  assert.equal(plural('key', 0), 'keys');
});

test('plural treats zero as plural, so an empty count reads right', () => {
  assert.equal(plural('category', 0), 'categories');
});

test('TextField does not capitalise a field that opted out', () => {
  // A regression guard for the forms layer, not for `capitalise` itself. The
  // field passes "none" for a passphrase, and "none" is a truthy string, so the
  // old truthiness check title-cased the secret anyway — setup stored
  // "A long..." while the lock screen compared the raw text and never matched.
  const forms = readFileSync(join(here, '..', 'src', 'ui', 'forms.tsx'), 'utf8');
  assert.match(forms, /caps === 'words' \? capitalise\(v\) : v/);
});

/* ---------------- label sentence case ---------------- */

test('sentenceCase lowers a shouted label and keeps the first letter', () => {
  assert.equal(sentenceCase('BUDGETED THIS MONTH'), 'Budgeted this month');
  assert.equal(sentenceCase('PIES'), 'Pies');
  assert.equal(sentenceCase('THIS WALLET'), 'This wallet');
  assert.equal(sentenceCase('ACCOUNT VALUE'), 'Account value');
});

test('sentenceCase leaves an acronym and a currency code standing', () => {
  assert.equal(sentenceCase('PIN'), 'PIN');
  assert.equal(sentenceCase('ETF'), 'ETF');
  assert.equal(sentenceCase('ACCOUNTS IN GBP'), 'Accounts in GBP');
  assert.equal(sentenceCase('EVERYDAY · GBP'), 'Everyday · GBP');
  assert.equal(sentenceCase('1D'), '1D');
});

test('sentenceCase never re-cases a string that is already a sentence', () => {
  assert.equal(sentenceCase('No transactions yet.'), 'No transactions yet.');
  assert.equal(sentenceCase('Keep a copy off this phone'), 'Keep a copy off this phone');
  assert.equal(sentenceCase(''), '');
});


/* ---------------- the name a signed-in card greets ---------------- */

/* The id token's `name` claim is the real answer, but a token minted before
   sign-in asked for the `profile` scope carries none. The card then read "Your
   account" for someone who is plainly signed in, so the address's own local part
   stands in. It must never be the address itself: that is the account page's
   detail, not a name. */
test('a name is derived from the address when the token carries none', () => {
  assert.equal(nameFromEmail('jeremy.vondee@example.com'), 'Jeremy Vondee');
  assert.equal(nameFromEmail('jeremy_vondee@example.com'), 'Jeremy Vondee');
  assert.equal(nameFromEmail('jeremy-vondee@example.com'), 'Jeremy Vondee');
  assert.equal(nameFromEmail('jeremy@example.com'), 'Jeremy');
  assert.equal(nameFromEmail('JEREMY@example.com'), 'JEREMY', 'only the first letter is raised');
  assert.equal(nameFromEmail('j.smith+news@example.com'), 'J Smith News');
});

test('no address means no invented name, and the caller keeps its own words', () => {
  assert.equal(nameFromEmail(''), '');
  assert.equal(nameFromEmail('signed in'), '', 'the store\'s own fallback is not an address');
  assert.equal(nameFromEmail('@example.com'), '');
});
