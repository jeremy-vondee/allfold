/* Allfold — one divider, and you can see it.

   There were two: `border` on the hand-written lists and `separator` on the
   shared Row. The quiet one is two shades off the card, so every list built
   from `Row` — wallets, currencies, insight rows, goals — read as one
   undivided block while the hand-written lists did not. The owner reported the
   missing lines, then reported them again as "very very thin".

   So: rows use `border`, the line is a whole pixel, and `separator` survives
   only for chart gridlines, where quiet is the point. A test, because the next
   new list will copy whichever token sits nearest. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function sources(dir = 'src') {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

test('no row divider is drawn with the quiet colour', () => {
  const offenders = [];
  for (const file of sources()) {
    if (file.endsWith('charts.tsx') || file.endsWith('theme.ts')) continue;
    const src = readFileSync(file, 'utf8');
    if (src.includes('p.separator')) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'p.separator is for chart gridlines only');
});

test('the shared Row divides on border, not on a hairline', () => {
  const components = readFileSync('src/ui/components.tsx', 'utf8');
  assert.match(components, /\{ borderBottomColor: p\.border \}/);
  const raw = components.slice(components.indexOf('\n  row: {'), components.indexOf('\n  rowLast:'));
  const row = raw.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  assert.match(row, /borderBottomWidth: 1/);
  assert.doesNotMatch(row, /hairlineWidth/);
});

test('the standalone Divider is a whole pixel too', () => {
  const components = readFileSync('src/ui/components.tsx', 'utf8');
  const divider = components.slice(components.indexOf('export function Divider'), components.indexOf('export function Divider') + 220);
  assert.match(divider, /height: 1/);
  assert.doesNotMatch(divider, /hairlineWidth/);
});

test('the privacy card runs its switches without a line between them', () => {
  const settings = readFileSync('src/screens/SettingsScreen.tsx', 'utf8');
  const card = settings.slice(settings.indexOf("t('settings.privacy')"), settings.indexOf("t('settings.currencies')"));
  const toggles = card.split('<ToggleRow').slice(1);
  assert.equal(toggles.length, 3, 'flip hide, usage, crashes');
  for (const toggle of toggles) {
    const block = toggle.slice(0, toggle.indexOf('/>'));
    assert.match(block, /last/, 'every one is a last row, so none draws a divider');
  }
});
