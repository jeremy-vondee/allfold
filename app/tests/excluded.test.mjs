/* Allfold — "counted in totals" exclusion.

   An account or holding can be left out of every total while still being listed
   and still being openable. The trap is the flag's round-trip: `excluded` is
   stored as an absent key when false, so an update has to be able to *clear* it,
   not just set it. A merge that only ever adds the key leaves an account stuck
   out of the totals after the user turns it back on. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { updateAccount, updateHolding } from '../src/logic/mutate.ts';
import { seedData } from '../src/logic/store.ts';

test('updateAccount sets and clears excluded', () => {
  const d = seedData();
  const id = d.accounts[0].id;

  const on = updateAccount(d, id, { excluded: true });
  assert.equal(on.ok, true);
  assert.equal(on.data.accounts.find((a) => a.id === id).excluded, true);

  const off = updateAccount(on.data, id, { excluded: false });
  assert.equal(off.ok, true);
  assert.equal(off.data.accounts.find((a) => a.id === id).excluded, undefined);
});

test('updateAccount leaves excluded alone when the patch omits it', () => {
  const d = seedData();
  const id = d.accounts[0].id;
  const on = updateAccount(d, id, { excluded: true });
  const renamed = updateAccount(on.data, id, { name: 'Renamed' });
  assert.equal(renamed.data.accounts.find((a) => a.id === id).excluded, true);
});

test('updateHolding sets and clears excluded', () => {
  const d = seedData();
  const id = d.holdings[0].id;

  const on = updateHolding(d, id, { excluded: true });
  assert.equal(on.ok, true);
  assert.equal(on.data.holdings.find((h) => h.id === id).excluded, true);

  const off = updateHolding(on.data, id, { excluded: false });
  assert.equal(off.ok, true);
  assert.equal(off.data.holdings.find((h) => h.id === id).excluded, undefined);
});
