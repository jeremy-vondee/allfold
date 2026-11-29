/* Every date is picked on the wheel, never typed.

   `DateField` opens three snapped columns — day, month, year — under one centre
   band, so a date is one scroll rather than a keyboard and a format to remember.
   Four fields still asked for `YYYY-MM-DD` by hand (a transaction, a transfer, a
   trade and a planned payment's next due date); this is the guard that stops a
   fifth appearing, and the reason the sweep was done at all. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../src/', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

const files = walk(root);
const read = (p) => readFileSync(p, 'utf8');

test('no screen asks for a date as text', () => {
  const offenders = files
    .filter((f) => /placeholder="YYYY-MM-DD"/.test(read(f)))
    .map((f) => f.slice(root.length));
  assert.deepEqual(offenders, [], 'a date typed as text should be a DateField');
});

test('every date field in the editors opens the wheel', () => {
  const screens = files.filter((f) => /screens\//.test(f));
  const missing = [];
  for (const file of screens) {
    const source = read(file);
    // Any `Field` whose label is a date, and any block holding a date state, must
    // render a DateField rather than a TextField.
    for (const match of source.matchAll(/<Field label="(Date|Next due|Due|Start date|Maturity date)"[^>]*>([\s\S]*?)<\/Field>/g)) {
      if (!/<DateField/.test(match[2])) missing.push(`${file.slice(root.length)}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, [], 'these date fields do not use the wheel');
});

test('a date field that looks forward passes a later year', () => {
  // A wheel with no `maxYear` stops at this year, so a future date — a planned
  // payment, a maturity, a goal — could not be reached at all.
  const planned = read(join(root, 'screens/PlannedEditor.tsx'));
  const block = planned.match(/<Field label="Next due"[\s\S]*?<\/Field>/)[0];
  assert.match(block, /maxYear=\{/, 'next due is a future date and needs a later cap');
});
