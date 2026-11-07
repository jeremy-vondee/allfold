/* Allfold — category suggestion tests.

   Two rules matter here and both are easy to get subtly wrong:

   - the core set must be a real subset of the catalogue (so a seed can never
     name something the picker does not know);
   - `remainingSuggestions` must hide what the user already has, by name and
     case-insensitively, or the UI offers to add a category that will then be
     refused as a duplicate.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SUGGESTED_CATEGORIES, coreCategories, remainingSuggestions,
} from '../src/data/categorySuggestions.ts';

test('the core set is a subset of the catalogue', () => {
  const all = new Set(SUGGESTED_CATEGORIES.map((c) => c.name));
  for (const c of coreCategories()) {
    assert.ok(all.has(c.name), `${c.name} is core but not in the catalogue`);
  }
});

test('the core set is small enough to be a first run and not a wall', () => {
  const core = coreCategories();
  assert.ok(core.length >= 4, 'too few core categories to label anything with');
  assert.ok(core.length <= 12, 'the seed must stay a handful, not the whole catalogue');
});

test('every suggestion has a name, an emoji and a colour', () => {
  for (const c of SUGGESTED_CATEGORIES) {
    assert.ok(c.name.trim().length > 0, 'a suggestion has no name');
    assert.ok(c.emoji.trim().length > 0, `${c.name} has no emoji`);
    assert.match(c.color, /^#[0-9a-f]{6}$/i, `${c.name} has a bad colour`);
  }
});

test('suggestion names are unique, so the chips do not collide', () => {
  const seen = new Set();
  for (const c of SUGGESTED_CATEGORIES) {
    const key = c.name.trim().toLowerCase();
    assert.ok(!seen.has(key), `duplicate suggestion: ${c.name}`);
    seen.add(key);
  }
});

test('remainingSuggestions hides what the user already has', () => {
  const rest = remainingSuggestions(['Groceries', 'Coffee']);
  const names = rest.map((c) => c.name);
  assert.ok(!names.includes('Groceries'), 'an owned category was still suggested');
  assert.ok(!names.includes('Coffee'), 'an owned category was still suggested');
  assert.ok(names.includes('Travel'), 'an unowned category went missing');
});

test('the match ignores case and surrounding space', () => {
  const rest = remainingSuggestions(['  groceries  ', 'COFFEE']);
  const names = rest.map((c) => c.name);
  assert.ok(!names.includes('Groceries'));
  assert.ok(!names.includes('Coffee'));
});

test('having everything leaves nothing to suggest', () => {
  const all = SUGGESTED_CATEGORIES.map((c) => c.name);
  assert.equal(remainingSuggestions(all).length, 0);
});

test('an empty ledger is offered the whole catalogue', () => {
  assert.equal(remainingSuggestions([]).length, SUGGESTED_CATEGORIES.length);
});
