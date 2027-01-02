/* Allfold — the crash screen explains itself in plain language and keeps the
   log text on the phone.

   The owner asked for a detailed crash message: plain language first (what
   happened, whether the money is safe, what to do), then the technical log.
   There is no React render harness here, so the boundary source is pinned the
   same way the other UI rules are. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/ui/ErrorBoundary.tsx', 'utf8');

test('the boundary keeps the component stack from componentDidCatch', () => {
  assert.match(src, /componentStack/, 'the stack is captured');
  assert.match(src, /this\.setState\(\{ stack: info\.componentStack/, 'the stack lands in state for the screen');
});

test('the screen says the data is unchanged and points to the problem log', () => {
  assert.match(src, /money and records stay saved/, 'plain reassurance about the data');
  assert.match(src, /Settings › Problem log/, 'the next step names the log');
  assert.match(src, /Try again/, 'the recovery action stays');
});

test('the technical log is rendered as selectable text after the explanation', () => {
  assert.match(src, /selectable/, 'the log can be selected and copied on the phone');
  assert.match(src, /error\.name.*error\.message/s, 'the error name and message are in the log');
  assert.match(src, /\{stack\}/, 'the component stack is rendered');
  // Plain explanation comes before the log block in the JSX.
  const explanation = src.indexOf('money and records stay saved');
  const log = src.indexOf('<Text selectable');
  assert.ok(explanation > 0 && log > explanation, 'plain language precedes the log');
});
