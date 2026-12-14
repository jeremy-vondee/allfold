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
   A list the logic already bounds (Insight caps its own rows; the import preview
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
  'GoalsScreen.tsx',
  'InvoicesScreen.tsx',
  'CurrencyScreen.tsx',
  'HoldingScreen.tsx',
  'InsightListScreen.tsx',
  'InvestScreen.tsx',
  'WalletScreen.tsx',
  'WalletsScreen.tsx',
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

/* The lists the perf review found uncapped, by the variable each is mapped
   over. A bare `.map` on any of these is the bug returning. They live on three
   screens since the Budgets tab was split: the caps and the payments stayed
   there, the goals moved to GoalsScreen and the four invoice groups to
   InvoicesScreen. */
test('the plan screens map no user-data list with a bare .map', () => {
  const cases = [
    ['BudgetsScreen.tsx', ['data.budgets', 'upcoming'], [/items=\{data\.budgets\}/, /items=\{upcoming\}/]],
    ['GoalsScreen.tsx', ['goals'], [/items=\{goals\}/]],
    // The invoice groups are rendered through their currency-filtered views
    // (`owedShown`, `owedSettledShown`, `payableShown`, `payableSettledShown`), so
    // the cap has to be asserted against those names — asserting the unfiltered
    // ones would pass while the list on screen was something else.
    [
      'InvoicesScreen.tsx',
      ['owed', 'settled', 'payable', 'payableSettled', 'owedShown', 'owedSettledShown', 'payableShown', 'payableSettledShown'],
      [/items=\{owedShown\}/, /items=\{owedSettledShown\}/, /items=\{payableShown\}/, /items=\{payableSettledShown\}/],
    ],
  ];
  const offenders = [];
  for (const [file, lists, capped] of cases) {
    const text = read(file);
    for (const list of lists) {
      if (new RegExp(`\\b${list.replace('.', '\\.')}\\.map\\(`).test(text)) offenders.push(`${file}: bare .map over ${list}`);
    }
    // And each of those lists is actually rendered through the cap, so the test
    // above cannot pass by the list simply having been dropped.
    for (const pattern of capped) if (!pattern.test(text)) offenders.push(`${file}: missing ${pattern}`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

/* The lists the perf review found uncapped, by the variable each is mapped over.
   A bare `.map` on any of these is the bug returning, and a file-level
   `CappedList` check would miss it — CurrencyScreen passed that check through
   its *transactions* list while its *accounts* list stayed uncapped. So these
   assert the specific list, not merely that the file uses the cap somewhere. */
test('the lists the perf review found unbounded render through CappedList', () => {
  const cases = [
    // The Insight tab shows three rows and links out; the unbounded list itself
    // lives on the pushed page, which is where the cap has to be.
    ['InsightListScreen.tsx', 'rows', /items=\{rows\}/], // the "What is due" list
    ['CurrencyScreen.tsx', 'accounts', /items=\{accounts\}/], // accounts in the ledger
    ['WalletsScreen.tsx', 'wallets', /items=\{wallets\}/], // every wallet, each with its total
  ];
  const offenders = [];
  for (const [file, list, capped] of cases) {
    const text = read(file);
    if (new RegExp(`\\b${list}\\.map\\(`).test(text)) offenders.push(`${file}: bare .map over ${list}`);
    if (!capped.test(text)) offenders.push(`${file}: ${list} is not rendered through CappedList`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});
