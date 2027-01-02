/* Allfold — controls that move money out of a goal or an investment are red.

   The owner asked for the money-out / take-out buttons to read as the way out:
   a red outline to open the step, a filled red button to confirm it. The
   money-in sibling keeps the ordinary blue primary. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const goal = readFileSync('src/screens/GoalScreen.tsx', 'utf8');
const holding = readFileSync('src/screens/HoldingScreen.tsx', 'utf8');

test('the goal take-out entry is a red outline', () => {
  assert.match(goal, /label=\{t\('gl\.takeOut'\)\} variant="dangerOutline"/);
});

test('the goal sheet confirm is red only in take-out mode', () => {
  assert.match(goal, /variant=\{out \? 'danger' : 'primary'\}/);
});

test('the cash-out entry is a red outline', () => {
  assert.match(holding, /label="Cash out" variant="dangerOutline"/);
});

test('the cash-out sheet confirm is red while roll-over keeps the primary', () => {
  assert.match(holding, /variant=\{ask === 'roll' \? 'primary' : 'danger'\}/);
});

test('the already-red money-out confirms stay red', () => {
  assert.match(holding, /label="Withdraw now" variant="danger"/);
  assert.match(holding, /label="Sell" variant="danger"/);
});
