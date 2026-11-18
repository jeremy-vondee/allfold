/* Every list that grows with the user's data must render through `CappedList`.

   Each screen is a `ScrollView`, not a `FlatList`, so a bare `.map` over a
   user-data list mounts every row at once. Opening an account a just-finished
   import filled with thousands of rows built tens of thousands of nodes in one
   commit and froze the thread for seconds — taps that landed during the freeze
   were swallowed, which is what "the buttons are slow" turned out to be. Capping
   the first paint keeps the DOM proportional to what is on screen.

   The cap is a *view* limit, never a data one: `CappedList` shows the first 50
   and reveals 50 more per "Show more", with the count of what is held back.

   This scans the source so a screen cannot quietly go back to a bare `.map`.
   A list the logic already bounds (Reports caps its own rows; the import preview
   shows 8; a currency strip has as many rows as currencies) is not listed. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const screens = join(here, '..', 'src', 'screens');
const read = (name) => readFileSync(join(screens, name), 'utf8');

/* Screens that render a list whose length the user's data decides. Each must
   route it through `CappedList`. */
const CAPPED_SCREENS = [
  'AccountScreen.tsx',
  'BudgetsScreen.tsx',
  'CategoriesScreen.tsx',
  'CurrencyScreen.tsx',
  'HoldingScreen.tsx',
  'InvestScreen.tsx',
  'WalletScreen.tsx',
];

test('screens with unbounded lists render them through CappedList', () => {
  const offenders = [];
  for (const name of CAPPED_SCREENS) {
    const text = read(name);
    if (!/\bCappedList\b/.test(text)) offenders.push(`${name}: does not use CappedList`);
    if (!/<CappedList\b/.test(text)) offenders.push(`${name}: imports CappedList but never renders one`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

/* The lists the perf review found uncapped in BudgetsScreen, by the variable
   each is mapped over. A bare `.map` on any of these is the bug returning. */
test('BudgetsScreen maps no user-data list with a bare .map', () => {
  const text = read('BudgetsScreen.tsx');
  const unbounded = ['data.budgets', 'upcoming', 'goals', 'owed', 'settled'];
  const offenders = unbounded.filter((list) => new RegExp(`\\b${list.replace('.', '\\.')}\\.map\\(`).test(text));
  assert.deepEqual(offenders, [], `bare .map over: ${offenders.join(', ')}`);
  // And each of those lists is actually rendered through the cap, so the test
  // above cannot pass by the list simply having been dropped.
  assert.match(text, /items=\{data\.budgets\}/);
  assert.match(text, /items=\{upcoming\}/);
  assert.match(text, /items=\{goals\}/);
  assert.match(text, /items=\{owed\}/);
  assert.match(text, /items=\{settled\}/);
});
