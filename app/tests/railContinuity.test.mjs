/* Allfold — the rail line is one continuous run, and both rail systems share
   its geometry.

   The owner reported gaps between the stops. The cause was the transaction
   rail drawing each segment inside a row's content box while the row carried
   vertical padding, leaving an empty strip between every pair of rows. These
   tests pin the fix so the segments extend through that padding and the two
   rail components keep the same gutter and marker column. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('Rail and RailGroup put the marker centre on the same column', () => {
  const rail = read('src/ui/Rail.tsx');
  assert.match(rail, /const GUTTER = 40/);
  assert.match(rail, /const MARK_X = 12/);
  const group = read('src/ui/SpendBars.tsx');
  // The 24px rail column centres its mark at 12.
  assert.match(group, /railCol: \{ width: 24/);
});

test('the Rail segment is faint like the transaction rail', () => {
  const rail = read('src/ui/Rail.tsx');
  assert.match(rail, /opacity: 0\.45/, 'the shared link uses the same faint line');
});

test('RailGroup segments extend through the row padding, so no seam opens', () => {
  const group = read('src/ui/SpendBars.tsx');
  assert.match(group, /top: -8/, 'the payment segment starts at the row edge, not the content edge');
  assert.match(group, /bottom: i === payments\.length - 1 \? '50%' : -8/, 'the last stop ends at its centre; others run to the row edge');
  assert.match(group, /top: '50%', bottom: -8/, 'the header segment reaches the first row');
  assert.doesNotMatch(group, /railLineLast/, 'the old half-row style is gone');
});

test('the day total sits at the right edge while the date stays by the rail', () => {
  const group = read('src/ui/SpendBars.tsx');
  assert.match(group, /dayName: \{ flex: 1/, 'the day name flexes, pushing its total right');
});

test('the budget planned list rides the same rail with an icon tile', () => {
  const budgets = read('src/screens/BudgetsScreen.tsx');
  assert.match(budgets, /import \{ Rail \} from '\.\.\/ui\/Rail'/, 'Rail is imported');
  const comment = budgets.indexOf('The same rail as the planned-payment page');
  assert.ok(comment > 0, 'the planned rail block exists');
  const start = budgets.lastIndexOf('<Rail>', comment);
  const block = budgets.slice(start, budgets.indexOf('</Rail>', comment));
  assert.match(block, /<Rail>/, 'the planned CappedList is wrapped in Rail');
  assert.match(block, /items=\{upcoming\}/);
  assert.match(block, /icon: transfer \? '🔁' : c\.emoji/, 'each planned row carries the icon tile');
  assert.doesNotMatch(block, /avatar=/, 'the detached avatar tile is gone from planned rows');
});

test('goal top-ups and debt payments group under a spoken day header with the day total', () => {
  const rail = read('src/ui/Rail.tsx');
  assert.match(rail, /export function RailDayHead/, 'the shared day header exists');
  const goal = read('src/screens/GoalScreen.tsx');
  assert.match(goal, /<RailDayHead/, 'goal top-ups render day headers');
  assert.match(goal, /day=\{prettyDay\(c\.date\)\.toUpperCase\(\)\}/, 'the header date is spoken');
  assert.match(goal, /dayNet\.get\(c\.date\)/, 'the header carries the day total');
  assert.match(goal, /groupByDay\(contributions/, 'goal contributions are grouped by day');
  assert.doesNotMatch(goal, /title=\{prettyDay\(c\.date\)\}/, 'the row no longer repeats the date as its title');
  const debt = read('src/screens/DebtScreen.tsx');
  assert.match(debt, /<RailDayHead/, 'debt payments render day headers');
  assert.match(debt, /day=\{prettyDay\(tx\.date\)\.toUpperCase\(\)\}/);
  assert.match(debt, /groupByDay\(payments/);
});

test('every Rail call site passes the faint line colour, not the hairline border', () => {
  for (const file of [
    'src/screens/AccountScreen.tsx',
    'src/screens/GoalScreen.tsx',
    'src/screens/DebtScreen.tsx',
    'src/screens/HoldingScreen.tsx',
    'src/screens/PlannedPaymentScreen.tsx',
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /line=\{p\.border\}|line: p\.border/, `${file} rail line uses the visible rail colour`);
    assert.match(src, /p\.text3/, `${file} has the rail line colour available`);
  }
});
