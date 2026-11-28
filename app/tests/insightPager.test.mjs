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

test('the highlight is moved by transform, not layout', () => {
  // `left`/`width` force a reflow per frame; the chip slides by an Animated
  // value so the movement is composited. The travelling `ind`/`indScale` rule
  // this test used to pin was replaced by the chip, so the invariant is the
  // same one applied to `pillX`: a rewrite must not drop it for a layout write.
  assert.match(src, /pillX\.setValue\(/, 'the chip slides by an Animated value');
  assert.match(src, /left:\s*pillX/, 'the chip is positioned by that value');
});

test('turning the strip moves the titles and not the pages', () => {
  // The strip is a scroll view of its own. A finger on it must turn the titles
  // and nothing else: the page is committed once, when the strip comes to rest.
  // The regression is a live `scrollTo` on the pager from the strip's own scroll
  // handler, which dragged the page bodies sideways under the finger.
  assert.doesNotMatch(src, /onPos/, 'the strip must not report its position to the pager');
  assert.match(
    src,
    /const stripSettle = \(i: number\) => \{\s*goTo\(i, false\);/,
    'the strip commits the page through `goTo`, which owns the ring maths and the scroll',
  );
});

test('a wrap keeps the copy it is showing built', () => {
  // Swiping from the first page to the last one goes via the leading copy, at
  // slot 0. Committing the page there moves `page` to the far end of the ring,
  // which puts the build window round the real page and leaves this copy outside
  // it — the slot the user is looking at unmounts and the screen shows bare
  // background until the row jumps on settle (measured 35 frames, ~580ms of black
  // on Summary to Balance). The copy must be held built for the wrap.
  assert.match(
    src,
    /if \(i === 0 \|\| i === LAST_SLOT\) \{[\s\S]*?setPage\(wrapTo\);[\s\S]*?setJumpSlot\(i\);/,
    'the wrapping slot must stay in the build window while it is on screen',
  );
});

test('the strip and the pager both yield to reduced motion', () => {
  assert.match(src, /const reduced = useReducedMotion\(\)/, 'the preference is read');
  assert.match(src, /animated: animate && !reduced/,
    'a tapped jump respects it');
  assert.match(src, /goTo\(i, false\)/,
    'a strip turn lands without animating, so the pages do not slide under the finger');
});
