/* Allfold — the planned-payment dates wear the same stops as the ledgers.

   Every other rail puts a mark inside the stop the line breaks at: a top-up's
   arrow, a transfer's, a trade's. The planned dates were the last bare dots, so
   the one rail that states a date's state never said which state it was. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync('src/screens/PlannedPaymentScreen.tsx', 'utf8');

test('every state has a mark, and the stop draws it', () => {
  assert.match(screen, /const STOP_ICON: Record<Dot, string>/);
  for (const state of ['done', 'late', 'next', 'skip', 'changed']) {
    assert.match(screen, new RegExp(`${state}: '`), `${state} has a glyph`);
  }
  const dot = screen.slice(screen.indexOf('<RailDot'), screen.indexOf('<RailDot') + 500);
  assert.match(dot, /icon=\{STOP_ICON\[stop\.dot\]\}/);
  assert.match(dot, /fill=\{p\.surface\}/, 'the disc breaks the line');
  assert.match(dot, /iconColor=/, 'and the glyph takes the state colour, so it is visible in the dark theme');
});
