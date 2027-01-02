/* Allfold — the range chips share the row width.

   Seven chips with fixed horizontal padding and space-between overflowed a
   phone card and clipped MAX. Equal flex cells keep every label inside. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/ui/RangeChips.tsx', 'utf8');

test('each chip flexes equally and centres its label', () => {
  assert.match(src, /chip: \{ flex: 1, alignItems: 'center'/);
  assert.match(src, /numberOfLines=\{1\}/, 'a label never wraps to two lines');
});

test('the row no longer spreads fixed-width chips with space-between', () => {
  assert.doesNotMatch(src, /justifyContent: 'space-between'/);
});
