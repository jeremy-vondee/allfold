/* Allfold — icon catalogue tests.

   The picker's search is the only way to reach an icon whose group you do not
   want to scan, so the words it matches on are worth pinning: a missing
   keyword is the difference between "coffee" finding ☕ and finding nothing.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_ICONS, CATEGORY_ICONS, ICON_GROUPS, ICON_WORDS, searchIcons,
} from '../src/data/icons.ts';

test('every icon has keywords, so none is unfindable', () => {
  const missing = ALL_ICONS.filter((e) => !ICON_WORDS[e]);
  assert.deepEqual(missing, []);
});

test('an icon may sit in two tabs, but a search shows it once', () => {
  // 📈 belongs under both Work and Invest on purpose. ALL_ICONS is the
  // de-duplicated set, so a search result never shows the same tile twice.
  const filed = ICON_GROUPS.flatMap((g) => g.icons);
  assert.ok(filed.length > ALL_ICONS.length, 'expected at least one icon in two tabs');
  assert.equal(new Set(ALL_ICONS).size, ALL_ICONS.length);
});

test('searching a word finds the icon that means it', () => {
  assert.ok(searchIcons('coffee').includes('☕'));
  assert.ok(searchIcons('rent').includes('🏠'));
  assert.ok(searchIcons('flight').includes('✈️'));
  assert.ok(searchIcons('crypto').includes('₿'));
});

test('searching a group name finds the whole group', () => {
  const travel = ICON_GROUPS.find((g) => g.name === 'Travel').icons;
  const hits = searchIcons('travel');
  for (const e of travel) assert.ok(hits.includes(e), `${e} missing from travel`);
});

test('an unknown word matches nothing rather than everything', () => {
  assert.deepEqual(searchIcons('zzzzz'), []);
});

test('an empty query returns nothing, so the picker shows the group instead', () => {
  assert.deepEqual(searchIcons(''), []);
  assert.deepEqual(searchIcons('   '), []);
});

test('the category shortlist is a subset of the catalogue', () => {
  // The Suggested tab must not offer something the full set does not have, or
  // de-duplication would be broken by the very list meant to sit on top of it.
  for (const e of CATEGORY_ICONS) assert.ok(ALL_ICONS.includes(e), `${e} not in catalogue`);
});
