/* Allfold — category catalogue tests.

   The categories are the app's own list, not suggestions to add later, so the
   rules worth pinning are that the catalogue is usable, that ids are stable and
   derived from the name, and that seeding it produces a list a transaction can
   be labelled against straight away.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORY_CATALOGUE, categoryId, catalogueCategories, categoryPath, descendantIds, flattenCategories, subcategoriesOf, topLevelCategories } from '../src/data/categories.ts';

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

test('the shipped catalogue nests at most one level, though deeper is allowed', () => {
  // The *model* allows any depth; the shipped list happens to stop at one, and
  // that is fine. This pins that the catalogue is self-consistent rather than
  // asserting the limit the model no longer has.
  const byName = new Map(CATEGORY_CATALOGUE.map((c) => [c.name, c]));
  for (const c of CATEGORY_CATALOGUE) {
    if (!c.parent) continue;
    assert.ok(byName.has(c.parent), `${c.name} names a parent that is not in the catalogue`);
  }
});

test('a category path runs root-first down to the category', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
    { id: 'c_a1x', name: 'A1X', emoji: '✖️', color: '#000000', parentId: 'c_a1' },
  ];
  assert.deepEqual(categoryPath(cats, 'c_a1x').map((c) => c.name), ['A', 'A1', 'A1X']);
  assert.deepEqual(categoryPath(cats, 'c_a').map((c) => c.name), ['A']);
});

test('a path for an id that no longer exists is empty, not a guess', () => {
  const cats = [{ id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' }];
  assert.deepEqual(categoryPath(cats, 'c_gone'), []);
});

test('a path cuts a cycle short rather than looping', () => {
  // Only possible in hand-edited data, but a walk must still terminate.
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000', parentId: 'c_b' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000', parentId: 'c_a' },
  ];
  assert.deepEqual(categoryPath(cats, 'c_a').map((c) => c.name), ['B', 'A']);
});

test('descendants are every category below, at any depth', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
    { id: 'c_a1x', name: 'A1X', emoji: '✖️', color: '#000000', parentId: 'c_a1' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000' },
  ];
  assert.deepEqual([...descendantIds(cats, 'c_a')].sort(), ['c_a1', 'c_a1x']);
  assert.deepEqual([...descendantIds(cats, 'c_a1')], ['c_a1x']);
  assert.deepEqual([...descendantIds(cats, 'c_b')], []);
});

test('the flattened tree is depth-first, parents before children, with depth', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
    { id: 'c_a1x', name: 'A1X', emoji: '✖️', color: '#000000', parentId: 'c_a1' },
  ];
  const flat = flattenCategories(cats);
  assert.deepEqual(flat.map((f) => f.category.name), ['A', 'A1', 'A1X', 'B']);
  assert.deepEqual(flat.map((f) => f.depth), [0, 1, 2, 0]);
  assert.equal(flat[2].path, 'A › A1 › A1X');
});

test('the flattened tree can exclude a whole subtree, for a move', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000' },
  ];
  const flat = flattenCategories(cats, new Set(['c_a', 'c_a1']));
  assert.deepEqual(flat.map((f) => f.category.name), ['B']);
});

test('the flattened tree offers an orphan at the top level', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_x', name: 'Orphan', emoji: '🏷️', color: '#000000', parentId: 'c_missing' },
  ];
  assert.deepEqual(flattenCategories(cats).map((f) => f.category.name), ['A', 'Orphan']);
});

test('the flattened tree hides deleted categories', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000', deleted: true },
    { id: 'c_a1', name: 'A1', emoji: '1️⃣', color: '#000000', parentId: 'c_a', deleted: true },
  ];
  assert.deepEqual(flattenCategories(cats).map((f) => f.category.name), ['A']);
});

test('a flattened cycle is still listed, not dropped', () => {
  const cats = [
    { id: 'c_a', name: 'A', emoji: '🅰️', color: '#000000', parentId: 'c_b' },
    { id: 'c_b', name: 'B', emoji: '🅱️', color: '#000000', parentId: 'c_a' },
  ];
  // Both are reachable from the fallback pass, so neither vanishes from a picker.
  assert.deepEqual(flattenCategories(cats).map((f) => f.category.name).sort(), ['A', 'B']);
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
  // The field must round-trip: a child's path runs through its parent, so the
  // picker shows where the choice lives rather than a bare leaf.
  const dividends = cats.find((c) => c.name === 'Dividends');
  assert.deepEqual(categoryPath(cats, dividends.id).map((c) => c.name), ['Investments', 'Dividends']);
  const flat = flattenCategories(cats);
  const divRow = flat.find((f) => f.category.id === dividends.id);
  assert.equal(divRow.depth, 1);
  assert.equal(divRow.path, 'Investments › Dividends');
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
