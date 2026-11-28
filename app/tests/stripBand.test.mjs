/* The strip's ring arithmetic, tested as arithmetic.

   Both bugs this file covers were in the same six lines and both were found in a
   browser, not by a test: a wrap came to rest a whole copy away from the band the
   bold style is keyed to (so the bold title was drawn 576px off-screen and the
   title under the bar stayed grey), and the band was half a title too wide at each
   end (so rounding escaped the middle copy and no title was highlighted at all).

   A source scan is what was here before, and it could not see a rounding error —
   it only checked that one helper called another. The arithmetic lives in
   `logic/stripBand.ts` so it can be exercised across the whole band instead. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SPACING, bandLow, centreIndex, floatIndex, isInRestCopy, pageOf, rebase,
  restAt, restCopy, ringWidth, tiledIndex,
} from '../src/logic/stripBand.ts';

// The real geometry: six pages in a 390px bar (iPhone 14 logical width).
const RING = { pages: 6 };
const VIEW = 390;

test('the band is exactly one copy wide', () => {
  assert.equal(ringWidth(RING), 6 * SPACING, 'six titles, 96px each');
  // One copy wide is what makes a single fold enough and folding unable to loop.
  const low = bandLow(RING, VIEW);
  assert.equal(low, ringWidth(RING) - VIEW / 2);
});

test('every offset in the band rounds into the middle copy', () => {
  // This is the invariant. The old band was 48px too wide at each end, and in
  // that margin `Math.round` tipped into the last copy — which is styled
  // `copy === 1` and never goes bold, so no title was highlighted there.
  const low = bandLow(RING, VIEW);
  const high = low + ringWidth(RING);
  let checked = 0;
  for (let x = low; x < high; x += 1) {
    const { copy } = pageOf(RING, centreIndex(VIEW, x));
    assert.equal(copy, restCopy(RING), `offset ${x} rounds into copy ${copy}, not the rest copy`);
    checked += 1;
  }
  assert.equal(checked, ringWidth(RING), 'the sweep covered the whole band');
});

test('just outside the band is rebased back in', () => {
  const low = bandLow(RING, VIEW);
  const rw = ringWidth(RING);
  // A fold is a scroll the eye cannot see, so both edges have to land in-band.
  for (const x of [low - 1, low - rw, low + rw - 1, low + rw, low + 2 * rw]) {
    const folded = rebase(RING, VIEW, x);
    assert.ok(folded >= low && folded < low + rw, `${x} folds to ${folded}, outside [${low}, ${low + rw})`);
    assert.equal(isInRestCopy(RING, VIEW, folded), true, `${x} folds into the rest copy`);
  }
});

test('rebasing is a no-op inside the band', () => {
  const low = bandLow(RING, VIEW);
  for (const x of [low, low + 1, low + SPACING, low + ringWidth(RING) - 1]) {
    assert.equal(rebase(RING, VIEW, x), x, `${x} is already in the band`);
  }
});

test('every page rests in the middle copy, at a whole title', () => {
  // The bug: `place` rested in the middle copy and the follower rested one copy
  // away, so after a wrap the bold title was 576px off-screen. Both go through
  // `restAt` now, so the guarantee is arithmetic rather than a convention.
  for (let page = 0; page < RING.pages; page++) {
    const x = restAt(RING, VIEW, tiledIndex(RING, page, restCopy(RING)));
    const { copy, page: landed } = pageOf(RING, centreIndex(VIEW, x));
    assert.equal(copy, restCopy(RING), `page ${page} rests in copy ${copy}`);
    assert.equal(landed, page, `page ${page} rests on its own title, not ${landed}`);
    // A whole index, or the title sits between two cells and neither is centred.
    assert.equal(floatIndex(VIEW, x), Math.round(floatIndex(VIEW, x)), 'rests on a title, not between two');
  }
});

test('every tiled index rests in the rest copy', () => {
  // Not only the pages: the follower may hand over any tiled index (a copy's
  // title), and each must still land in the middle copy after folding.
  for (let copy = 0; copy < 3; copy++) {
    for (let page = 0; page < RING.pages; page++) {
      const x = restAt(RING, VIEW, tiledIndex(RING, page, copy));
      assert.equal(isInRestCopy(RING, VIEW, x), true,
        `copy ${copy} page ${page} does not rest in the middle copy`);
    }
  }
});

test('a rest offset is the same whichever copy it was asked from', () => {
  // The copies are identical, so asking for page p in any copy has to give the
  // same resting offset — otherwise the follower and `place` disagree by a copy.
  for (let page = 0; page < RING.pages; page++) {
    const froms = [0, 1, 2].map(copy => restAt(RING, VIEW, tiledIndex(RING, page, copy)));
    assert.equal(new Set(froms).size, 1, `page ${page} rests at ${froms.join(', ')} depending on the copy`);
  }
});

test('folding is idempotent', () => {
  // `onScroll` folds on every event, so a fold that is not idempotent would walk
  // the row a copy per frame.
  const rw = ringWidth(RING);
  for (let x = bandLow(RING, VIEW) - 3 * rw; x < bandLow(RING, VIEW) + 3 * rw; x += 37) {
    const once = rebase(RING, VIEW, x);
    assert.equal(rebase(RING, VIEW, once), once, `${x} folds twice to a different place`);
  }
});

test('the rest copy is the middle of three', () => {
  assert.equal(restCopy(RING), 1, 'tiled three times, so the middle copy is 1');
  assert.equal(restCopy({ pages: 6, copies: 5 }), 2, 'and it follows the tiling');
});

test('pageOf never returns a negative page for a folded offset', () => {
  // `rebase` can move an offset down by a copy, which makes the tiled index
  // negative. A page index of -1 would style no title at all.
  for (let x = bandLow(RING, VIEW) - 2 * ringWidth(RING); x < bandLow(RING, VIEW); x += 53) {
    const { page } = pageOf(RING, centreIndex(VIEW, rebase(RING, VIEW, x)));
    assert.ok(page >= 0 && page < RING.pages, `page ${page} is outside 0..${RING.pages - 1}`);
  }
});

test('a narrower bar still keeps every page in the rest copy', () => {
  // The band depends on the bar's width, so it must hold at the smallest width
  // the app runs at rather than only at the one the bug was seen on.
  for (const viewW of [320, 360, 390, 428]) {
    for (let page = 0; page < RING.pages; page++) {
      const x = restAt(RING, viewW, tiledIndex(RING, page, restCopy(RING)));
      assert.equal(isInRestCopy(RING, viewW, x), true,
        `page ${page} misses the rest copy at ${viewW}px`);
    }
  }
});
