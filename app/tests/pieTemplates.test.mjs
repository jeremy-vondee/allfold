/* Allfold — ready-made pie tests.

   The rule that matters: a template's weights must sum to exactly 100. A pie
   whose targets do not sum to 100 cannot be rebalanced, so a template that broke
   that would create a pie that is broken from the moment it is copied — and the
   user would have no idea why the rebalance button did nothing.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PIE_TEMPLATES, remainingPieTemplates } from '../src/data/pieTemplates.ts';
import { targetsBalanced } from '../src/logic/pie.ts';
import { isKnownCurrency } from '../src/data/currencies.ts';

test('every template fills in its name, icon, colour and note', () => {
  for (const t of PIE_TEMPLATES) {
    assert.ok(t.name.trim().length > 0, 'a template has no name');
    assert.ok(t.emoji.trim().length > 0, `${t.name} has no emoji`);
    assert.match(t.tint, /^#[0-9a-f]{6}$/i, `${t.name} has a bad colour`);
    assert.ok(t.note.trim().length > 0, `${t.name} has no note`);
  }
});

test('template names are unique', () => {
  const seen = new Set();
  for (const t of PIE_TEMPLATES) {
    const key = t.name.trim().toLowerCase();
    assert.ok(!seen.has(key), `duplicate template: ${t.name}`);
    seen.add(key);
  }
});

test("every template's weights sum to 100", () => {
  for (const t of PIE_TEMPLATES) {
    const weights = t.slices.map((s) => s.targetWeight);
    assert.ok(
      targetsBalanced(weights),
      `${t.name} weighs ${weights.reduce((a, b) => a + b, 0)}%, not 100%`,
    );
  }
});

test('every template has at least two slices', () => {
  // A one-slice pie is always exactly on target, which makes the whole feature
  // pointless. Two is the fewest that can drift.
  for (const t of PIE_TEMPLATES) {
    assert.ok(t.slices.length >= 2, `${t.name} has fewer than two slices`);
  }
});

test('every slice names a real instrument in a currency the app knows', () => {
  for (const t of PIE_TEMPLATES) {
    for (const s of t.slices) {
      assert.ok(s.symbol.trim().length > 0, `${t.name} has a slice with no symbol`);
      assert.ok(s.name.trim().length > 0, `${t.name}/${s.symbol} has no name`);
      assert.ok(isKnownCurrency(s.currency), `${t.name}/${s.symbol} is in ${s.currency}`);
      assert.ok(s.targetWeight > 0, `${t.name}/${s.symbol} weighs nothing`);
    }
  }
});

test('every template slice is a Stock, because a pie is a stock mix', () => {
  // A template with an ETF slice would create a pie that `createPie` refuses —
  // the two rules have to agree, or "copy this pie" fails on the copy.
  for (const t of PIE_TEMPLATES) {
    for (const s of t.slices) {
      assert.equal(s.kind, 'Stock', `${t.name}/${s.symbol} is a ${s.kind}, not a Stock`);
    }
  }
});

test('remainingPieTemplates hides a pie the user already has', () => {
  const rest = remainingPieTemplates(['Tech growth']).map((t) => t.name);
  assert.ok(!rest.includes('Tech growth'), 'an owned template was still offered');
  assert.ok(rest.includes('All-weather'), 'an unowned template went missing');
});

test('the pie template match ignores case and space', () => {
  const rest = remainingPieTemplates(['  tech growth  ']).map((t) => t.name);
  assert.ok(!rest.includes('Tech growth'));
});

test('an empty app is offered every pie template', () => {
  assert.equal(remainingPieTemplates([]).length, PIE_TEMPLATES.length);
});
