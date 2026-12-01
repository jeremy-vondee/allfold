/* Allfold — first-run rules.

   Setup's second question has four answers, and each one writes something
   different. The rules live in logic/firstRun.ts so a screen cannot invent a
   fifth, and so this file can pin what each answer produces.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FIRST_ENTRY, firstEntryFor, landingFor } from '../src/logic/firstRun.ts';

test('import lands on the importer and writes nothing', () => {
  assert.deepEqual(landingFor('import'), {
    push: 'import',
    seedSample: false,
    createWallet: false,
  });
});

test('wallet creates one wallet and does not seed', () => {
  assert.deepEqual(landingFor('wallet'), {
    push: null,
    seedSample: false,
    createWallet: true,
  });
});

test('sample seeds the demo ledger and pushes nothing', () => {
  assert.deepEqual(landingFor('sample'), {
    push: null,
    seedSample: true,
    createWallet: false,
  });
});

test('skip lands on the empty ledger with nothing written', () => {
  assert.deepEqual(landingFor('skip'), {
    push: null,
    seedSample: false,
    createWallet: false,
  });
});

test('an unknown answer is refused rather than silently treated as skip', () => {
  assert.throws(() => landingFor('nonsense'), /Unknown setup choice/);
});

test('the first entry is £3.20 in a two-decimal currency', () => {
  assert.equal(firstEntryFor('GBP').amountMinor, 320);
  assert.equal(firstEntryFor('NGN').amountMinor, 320);
});

test('the first entry is a whole amount where the currency has no decimals', () => {
  // 3.20 yen is a fraction of a yen; nobody prices a coffee that way.
  assert.equal(firstEntryFor('JPY').amountMinor, 500);
});

test('the first entry names one payee and one category, shared by card and sheet', () => {
  assert.equal(firstEntryFor('GBP').payee, FIRST_ENTRY.payee);
  assert.equal(firstEntryFor('GBP').category, FIRST_ENTRY.category);
});
