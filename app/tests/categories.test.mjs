/* Allfold — category catalogue tests.

   The categories are the app's own list, not suggestions to add later, so the
   rules worth pinning are that the catalogue is usable, that ids are stable and
   derived from the name, and that seeding it produces a list a transaction can
   be labelled against straight away.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORY_CATALOGUE, categoryId, catalogueCategories } from '../src/data/categories.ts';

test('every category has a name, an emoji and a colour', () => {
  for (const c of CATEGORY_CATALOGUE) {
    assert.ok(c.name.trim().length > 0, 'a category has no name');
    assert.ok(c.emoji.trim().length > 0, `${c.name} has no emoji`);
    assert.match(c.color, /^#[0-9a-f]{6}$/i, `${c.name} has a bad colour`);
  }
});

test('category names are unique, so the picker has no collisions', () => {
  const seen = new Set();
  for (const c of CATEGORY_CATALOGUE) {
    const key = c.name.trim().toLowerCase();
    assert.ok(!seen.has(key), `duplicate category: ${c.name}`);
    seen.add(key);
  }
});

test('the catalogue is big enough to label real life', () => {
  assert.ok(CATEGORY_CATALOGUE.length >= 20, 'too few categories to label anything with');
});

test('an id is derived from the name and is stable', () => {
  assert.equal(categoryId('Food & Dining'), 'c_food_dining');
  assert.equal(categoryId('  Groceries '), 'c_groceries');
  assert.equal(categoryId('Bills & Utilities'), 'c_bills_utilities');
  // Same name, same id — so reordering the catalogue never re-points a stored
  // transaction at a different category.
  assert.equal(categoryId('Travel'), categoryId('travel'));
});

test('seeding the catalogue yields unique, top-level categories', () => {
  const seeded = catalogueCategories();
  assert.equal(seeded.length, CATEGORY_CATALOGUE.length);
  const ids = new Set(seeded.map((c) => c.id));
  assert.equal(ids.size, seeded.length, 'seeded category ids collide');
  for (const c of seeded) {
    assert.ok(c.id.length > 2, `${c.name} has an unusable id`);
    assert.ok(c.name.trim().length > 0, 'a seeded category has no name');
  }
});
