/* Allfold — money can leave a goal from the page, not only from a menu.

   "Take money out" lived in the ⋮ menu. The menu is where edits live; a button
   that moves money belongs on the page with the other one that moves money. The
   owner reported the withdrawal as missing twice before this was believed, so a
   test holds the button where he looks. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const goal = readFileSync('src/screens/GoalScreen.tsx', 'utf8');

test('the goal page draws a take-out button beside the top-up button', () => {
  const pair = goal.slice(goal.indexOf('s.pairButtons'), goal.indexOf('s.pairButtons') + 700);
  assert.match(pair, /t\('gl\.addTopUp'\)/, 'the top-up is still there');
  assert.match(pair, /t\('gl\.takeOut'\)/, 'and a take-out beside it');
  assert.match(pair, /setWithdrawing\(true\)/, 'opening the withdrawal sheet, not the top-up one');
});

test('the menu keeps its own entry, so the action is never orphaned', () => {
  assert.match(goal, /title=\{t\('gl\.takeOut'\)\}/);
});
