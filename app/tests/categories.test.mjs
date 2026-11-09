/* Allfold — category catalogue tests.

   The categories are the app's own list, not suggestions to add later, so the
   rules worth pinning are that the catalogue is usable, that ids are stable and
   derived from the name, and that seeding it produces a list a transaction can
   be labelled against straight away.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORY_CATALOGUE, categoryId, catalogueCategories, splitCategoryId, subcategoriesOf, topLevelCategories } from '../src/data/categories.ts';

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

test('a subcategory id folds in its parent, so names may repeat across parents', () => {
  // Names are only unique among siblings, so a name-only id would collide the
  // moment two parents have a "Coffee". The parent is part of the identity.
  assert.notEqual(categoryId('Coffee', 'Food & Dining'), categoryId('Coffee', 'Work'));
  assert.equal(categoryId('Coffee', 'Food & Dining'), 'c_food_dining_coffee');
  // And a top-level id is unchanged by the parent feature.
  assert.equal(categoryId('Coffee'), 'c_coffee');
});

test('every catalogue parent resolves to a real entry', () => {
  const names = new Set(CATEGORY_CATALOGUE.map((c) => c.name));
  for (const c of CATEGORY_CATALOGUE) {
    if (c.parent) {
      assert.ok(names.has(c.parent), `${c.name} names a parent "${c.parent}" that is not in the catalogue`);
    }
  }
});

test('the catalogue nests one level deep only', () => {
  const byName = new Map(CATEGORY_CATALOGUE.map((c) => [c.name, c]));
  for (const c of CATEGORY_CATALOGUE) {
    if (!c.parent) continue;
    const parent = byName.get(c.parent);
    assert.equal(parent.parent, undefined, `${c.name} nests two levels deep under ${c.parent}`);
  }
});

test('a subcategory id splits back into its parent and itself', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
  ];
  assert.deepEqual(splitCategoryId(cats, 'c_a1'), { parentId: 'c_a', childId: 'c_a1' });
});

test('a top-level id splits into itself and no subcategory', () => {
  // The form shows the subcategory field as "None" when a transaction is filed
  // under the bare category, so this half must come back empty rather than
  // pointing at the category twice.
  const cats = [{ id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' }];
  assert.deepEqual(splitCategoryId(cats, 'c_a'), { parentId: 'c_a', childId: '' });
});

test('an id that no longer exists still comes back as the parent', () => {
  // A transaction can outlive the category it names. The form must show that
  // missing category rather than silently jumping to a different one.
  const cats = [{ id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' }];
  assert.deepEqual(splitCategoryId(cats, 'c_gone'), { parentId: 'c_gone', childId: '' });
});

test('the category field offers top-level categories, not subcategories', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
  ];
  assert.deepEqual(topLevelCategories(cats).map((c) => c.name), ['A', 'B']);
  assert.deepEqual(subcategoriesOf(cats, 'c_a').map((c) => c.name), ['A1']);
  assert.deepEqual(subcategoriesOf(cats, 'c_b'), []);
});

test('a subcategory whose parent is gone is offered at the top level', () => {
  // Hand-edited or half-deleted data can leave a dangling parent. The label is
  // still on the Categories screen, so the picker must still offer it.
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_x', name: 'Orphan', emoji: '🏷️', color: '#000000', parentId: 'c_missing' },
  ];
  assert.deepEqual(topLevelCategories(cats).map((c) => c.name), ['A', 'Orphan']);
});

test('a deleted category is kept out of the pickers', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000', deleted: true },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
    { id: 'c_a2', name: 'A2', emoji: '2️⃣', color: '#000000', parentId: 'c_a', deleted: true },
  ];
  // A tombstone is not a label to file new money under, so neither list shows it.
  assert.deepEqual(topLevelCategories(cats).map((c) => c.name), ['A']);
  assert.deepEqual(subcategoriesOf(cats, 'c_a').map((c) => c.name), ['A1']);
});

test('the seeded investment subcategories hang off Investments', () => {
  const cats = catalogueCategories();
  const investments = cats.find((c) => c.name === 'Investments');
  assert.ok(investments, 'Investments is in the catalogue');
  const children = subcategoriesOf(cats, investments.id).map((c) => c.name);
  for (const name of ['Dividends', 'Capital Gains', 'Investment Fees', 'Brokerage Fees']) {
    assert.ok(children.includes(name), `${name} is a subcategory of Investments`);
  }
  // The two fields must round-trip: splitting a child's id gives back the parent
  // the Category field shows and the child the Subcategory field shows.
  const dividends = cats.find((c) => c.name === 'Dividends');
  assert.deepEqual(splitCategoryId(cats, dividends.id), {
    parentId: investments.id,
    childId: dividends.id,
  });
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
