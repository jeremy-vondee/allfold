/* Allfold — the budget summary and the insight summary are one card.

   Both tabs open on the same shape: a label, the lead figure, one line of
   context, a split bar and the two figures again as a legend. Only the paint
   differs — the budget tab keeps its brand blue. The bar's inks are the app's
   money colours in both: red for what went out, green for what is left or came
   in, never a white-on-blue pair that means nothing anywhere else.

   Verified here because a hero tone is exactly the kind of prop that gets
   hard-coded back to white the next time someone wants "contrast". */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('the budget hero is the shared summary card, painted the brand blue', () => {
  const budget = read('src/screens/BudgetsScreen.tsx');
  assert.match(budget, /<SummaryCard[\s\S]{0,200}tone="hero"/);
  assert.match(read('src/ui/components.tsx'), /backgroundColor: p\.hero/);
});

test('the budget bar spends red and keeps green, as insight draws money out and in', () => {
  const budget = read('src/screens/BudgetsScreen.tsx');
  const parts = budget.slice(budget.indexOf('parts={['), budget.indexOf('parts={[') + 700);
  assert.match(parts, /color: p\.neg/, 'spent is the money-out red');
  assert.match(parts, /color: p\.pos/, 'remaining is the money-in green');
  assert.doesNotMatch(parts, /HERO_INK|HERO_POS|HERO_NEG/, 'no hero-only ink on the bar');
});

test('insight draws the same card from the same component', () => {
  const insight = read('src/screens/InsightsScreen.tsx');
  assert.match(insight, /<SummaryCard/);
  assert.match(insight, /color: p\.pos/);
  assert.match(insight, /color: p\.neg/);
});
