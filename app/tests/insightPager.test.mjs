/* The Insight pager is a ring, and a tap must travel the short way round it.

   Two bugs this pins, both measured in the browser:

   1. A tap always animated forward. From Summary, Balance is one step backwards
      round the ring, but `goTo` scrolled to the page's own slot, which is five
      steps forward: measured 445 ms and six page bodies painted (slots
      1->2->3->4->5->6) for what should be a single step. `goTo` now picks the
      nearer of the page's own slot and its two copies, which lands on the
      trailing copy (1->0->6).

   2. The copy a tap lands on was not built. `page` has not moved yet when the
      animation starts, so the copy sat outside the one-neighbour build window
      and the row slid into an empty slot.

   A source scan is the right shape here, as in `navScroll.test.mjs`: the tests
   are `node --test` over pure logic with no renderer, and both invariants are
   structural — an edit that hardcodes `i + FIRST`, or that drops the jump slot
   from the build window, is the regression. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'src', 'screens', 'InsightsScreen.tsx'), 'utf8');

test('a tapped page animates the shorter way round the ring', () => {
  // The candidate slots a page can be reached by: its own, and the two copies.
  assert.match(
    src,
    /\[direct,\s*direct \+ PAGES\.length,\s*direct - PAGES\.length\]/,
    "goTo must consider the wrapped slots, not only the page's own slot",
  );
  // And it must pick by distance, or the candidates are decoration.
  assert.match(src, /Math\.abs\(c - from\)\s*<\s*Math\.abs\(best - from\)/,
    'the nearest candidate slot must win, so a tap takes one step not five');
});

test('a tap landing on a copy builds that copy', () => {
  // Without this the row slides into an empty slot, because `page` has not moved
  // yet and the copy is outside the one-neighbour build window.
  assert.match(src, /const built = [^\n]*\|\|\s*i === jumpSlot/,
    'the slot a tap is animating to must be built while it animates');
});

test('the accent rule is moved by transform, not layout', () => {
  // `left`/`width` force a reflow per frame; the rule slides and stretches by
  // transform so the movement is composited. This is main's own rule and a
  // rewrite must not quietly drop it for a layout write.
  assert.match(src, /ind\.setValue\(\{ x:/, 'the rule slides by transform');
  assert.match(src, /indScale\.setValue\(/, 'the rule stretches by scale');
});

test('the strip and the pager both yield to reduced motion', () => {
  assert.match(src, /const reduced = useReducedMotion\(\)/, 'the preference is read');
  assert.match(src, /scrollTo\(\{ x: best \* width, animated: !reduced \}\)/,
    'a tapped jump respects it');
});
