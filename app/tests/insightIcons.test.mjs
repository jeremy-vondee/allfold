/* Allfold — every row in Insight leads with a mark.

   Insight is six pages of lists, and a list row without its icon is the one
   visual slip the owner caught by hand twice: the wallet rows carried two
   letters, the spending bars carried nothing at all. A bar or a row that names
   a category, a currency or a wallet must show that thing's own mark, so the
   same category looks the same on Budgets, on Spending and in its payments. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('every Row in the insight pages passes an avatar', () => {
  for (const file of [
    'src/screens/InsightsScreen.tsx',
    'src/screens/InsightListScreen.tsx',
    'src/screens/InsightDetailScreen.tsx',
  ]) {
    const src = read(file);
    const rows = src.split('<Row').slice(1);
    assert.ok(rows.length > 0, `${file} draws rows`);
    for (const row of rows) {
      const block = row.slice(0, row.indexOf('/>'));
      assert.match(block, /avatar=/, `${file}: every row leads with a mark`);
    }
  }
});

test('a wallet row shows the wallet\u2019s icon, not its initials', () => {
  for (const file of ['src/screens/InsightsScreen.tsx', 'src/screens/InsightListScreen.tsx']) {
    const src = read(file);
    assert.doesNotMatch(src, /<Glyph label=\{w\.name\}/, `${file} uses the wallet's own emoji`);
    assert.match(src, /<Avatar label=\{w\.emoji\}/, `${file} uses the wallet's own emoji`);
  }
});

test('a spending bar carries the category glyph, on the page and in the list', () => {
  assert.match(read('src/screens/InsightsScreen.tsx'), /icon=\{categoryById\(data, r\.id\)\.emoji\}/);
  assert.match(read('src/screens/InsightListScreen.tsx'), /icon=\{categoryById\(data, g\.id\)\.emoji\}/);
});

test('a payment on the rail carries the category glyph', () => {
  const src = read('src/screens/InsightsScreen.tsx');
  assert.match(src, /icon: categoryById\(data, t\.cat\)\.emoji/);
});

test('the insight detail page carries the parent mark, not two account letters', () => {
  const src = read('src/screens/InsightDetailScreen.tsx');
  assert.doesNotMatch(src, /slice\(0, ?2\)/, 'no initials tile on the detail page');
  assert.match(src, /<Avatar label=\{wallet\?\.emoji \?\? '👛'\} \/>/, 'a wallet detail keeps the wallet emoji');
  assert.match(src, /<Glyph label=\{money\} cur=\{money\} \/>/, 'a currency detail keeps the flag');
});

test('SpendBarRow can draw that glyph', () => {
  const bars = read('src/ui/SpendBars.tsx');
  assert.match(bars, /icon\?: string/);
  assert.match(bars, /barIcon/);
});
