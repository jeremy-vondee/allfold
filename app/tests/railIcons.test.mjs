/* Allfold — every rail stop carries its mark.

   A rail is the one list in the app that has to say *which way the money went*,
   not merely that a row happened: a top-up, a withdrawal, a transfer leg, a debt
   payment, a trade. The mark lives inside the stop rather than in a tile beside
   it, so the line breaks at the icon and reads as a timeline.

   The rule is a test because the shape is easy to half-apply: one screen passing
   `icon` while another still passes `avatar` leaves two rails that look almost
   the same, which is worse than one shape used everywhere. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('a rail stop draws its icon inside the dot', () => {
  const rail = read('src/ui/Rail.tsx');
  assert.match(rail, /icon\?: string/, 'RailDot takes an icon');
  assert.match(rail, /s\.disc/, 'the icon is drawn in a disc, not beside a dot');
  assert.match(rail, /discIcon/, 'the glyph has its own size');
});

test('Row passes the icon through to the stop and fills it with the surface', () => {
  const components = read('src/ui/components.tsx');
  assert.match(components, /rail\?: \{ color: string; line: string; last: boolean; icon\?: string \}/);
  assert.match(components, /icon=\{rail\.icon\}/);
  assert.match(components, /fill=\{p\.surface\}/);
});

test('every money rail passes an icon and none of them passes an avatar tile', () => {
  const rails = {
    'src/screens/GoalScreen.tsx': /icon: c\.amount < 0 \? '↗️' : '↙️'/,
    'src/screens/AccountScreen.tsx': /icon: leg\.outgoing \? '↗️' : '↙️'/,
    'src/screens/DebtScreen.tsx': /icon: debt\.emoji/,
  };
  for (const [file, icon] of Object.entries(rails)) {
    const src = read(file);
    assert.match(src, icon, `${file} puts a mark in the stop`);
    const railBlock = src.slice(src.indexOf('rail={{'), src.indexOf('rail={{') + 400);
    assert.doesNotMatch(railBlock, /avatar=/, `${file} does not also draw a tile beside the stop`);
  }
});

test('the trades rail carries the direction too, with an arrow', () => {
  const holding = read('src/screens/HoldingScreen.tsx');
  assert.match(holding, /icon=\{t\.cash < 0 \? '↗️' : '↙️'\}/);
  assert.match(holding, /fill=\{p\.surface\}/);
});
