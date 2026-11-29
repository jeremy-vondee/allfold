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
  SPACING, bandLow, centreIndex, chipWidthFor, CHIP_MAX, CHIP_MIN, CHIP_PAD,
  builtSlots, floatIndex, isInRestCopy, pageOf, rebase, restAt, restCopy, ringWidth,
  tiledIndex,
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

// The chip is sized from the title's ink, not from its cell. The titles are
// per-word and their ink varies by a third, so a chip the width of the cell is
// snug around one and loose around the next — the "highlight does not fit the
// title" report. Measured in the app's own face at 15px: `Assets` inks 44.4px,
// `Summary` 66.5px, against a 96px cell.
const INK = { Assets: 44.4, Balance: 55.4, Outlook: 55.4, Cashflow: 64.6, Spending: 66.4, Summary: 66.5 };

test('the chip clears every title by the same margin', () => {
  // The invariant: whatever the title, the gap between its ink and the chip's
  // edge is CHIP_PAD — the chip fits each title, not just the widest.
  const gaps = Object.entries(INK)
    .filter(([, ink]) => ink + CHIP_PAD * 2 <= CHIP_MAX && ink + CHIP_PAD * 2 >= CHIP_MIN)
    .map(([name, ink]) => ({ name, gap: (chipWidthFor(ink) - ink) / 2 }));
  assert.ok(gaps.length >= 4, `only ${gaps.length} titles were exercised`);
  for (const { name, gap } of gaps) {
    assert.ok(Math.abs(gap - CHIP_PAD) < 0.001, `${name} has ${gap}px of clearance, not ${CHIP_PAD}`);
  }
});

test('every real title fits its chip without being clipped', () => {
  for (const [name, ink] of Object.entries(INK)) {
    const w = chipWidthFor(ink);
    assert.ok(w >= ink, `${name} inks ${ink}px into a ${w}px chip — it would clip`);
    assert.ok(w <= CHIP_MAX, `${name}'s chip is ${w}px, past the ${CHIP_MAX}px cap`);
  }
});

test('a short title still gets a chip rather than a tight box', () => {
  // A one-word title must not produce a chip that hugs its letters: two letters
  // in the bold face would otherwise measure ~24px and read as a smudge.
  assert.equal(chipWidthFor(10), CHIP_MIN, 'floored at the minimum');
  assert.equal(chipWidthFor(0), CHIP_MIN, 'even for no ink at all');
});

test('a long title is capped at its cell, never past it', () => {
  // Cells are the unit of travel, so a chip wider than one would overlap the
  // neighbouring titles. Better to ellipsize the text than overlap the chip.
  assert.equal(chipWidthFor(500), CHIP_MAX, 'capped');
  assert.ok(CHIP_MAX < SPACING, 'and the cap is inside one cell');
});

test('the chip width is monotonic in the ink width', () => {
  // A wider title never gets a narrower chip — that would be the chip jumping
  // about as the strip turned.
  let prev = -1;
  for (let ink = 0; ink <= 140; ink += 2) {
    const w = chipWidthFor(ink);
    assert.ok(w >= prev, `ink ${ink} got ${w}px after ${prev}px`);
    prev = w;
  }
});

// The build window, and the blank page it used to leave.

// The pager's own geometry: eight slots, six pages, `FIRST` = 1, so the row is
// [Balance, Summary, Assets, Spending, Cashflow, Outlook, Balance, Summary].
const FIRST = 1;
const PAGES = 6;
const SLOT_COUNT = PAGES + 2;   // one copy of the pages, plus one at each end
const slots = (active, pinned = []) => builtSlots(SLOT_COUNT, active, FIRST, pinned);

test('at rest, the active page and its two neighbours are built', () => {
  assert.deepEqual(slots(0), [0, 1, 2], 'on Summary');
  assert.deepEqual(slots(5), [5, 6, 7], 'on Balance');
  assert.deepEqual(slots(3), [3, 4, 5], 'mid-ring');
});

test('a pinned slot is built even when the window has left it behind', () => {
  // The bug: a tap on Summary from Balance commits `page = 0` at once, so the
  // window swings to slots 0..2 while the row is still visibly sitting on slot 6.
  // Slot 6 was dropped, unmounted, and painted blank for the whole flight.
  const built = slots(0, [6]);
  assert.ok(built.includes(6), 'the slot the row is leaving stays mounted');
  assert.deepEqual(built, [0, 1, 2, 6], 'and the window is kept, not replaced');
});

test('both ends of a wrap move are built', () => {
  // Balance -> Summary: leaving slot 6, travelling to the copy at slot 7.
  const built = slots(0, [6, 7]);
  assert.ok(built.includes(6), 'departing slot');
  assert.ok(built.includes(7), 'arriving copy');
  assert.deepEqual(built, [0, 1, 2, 6, 7]);
});

test('pinning a slot already in the window changes nothing', () => {
  // The ordinary tap must not pay for the wrap's fix.
  assert.deepEqual(slots(0, [1]), [0, 1, 2]);
  assert.deepEqual(slots(3, [3]), [3, 4, 5]);
});

test('a pin outside the row is ignored rather than built', () => {
  assert.deepEqual(slots(0, [-1, 8, 99]), [0, 1, 2]);
});

test('the window never runs off either end of the row', () => {
  assert.deepEqual(slots(0), [0, 1, 2], 'no negative slot at the low end');
  assert.deepEqual(slots(5), [5, 6, 7], 'no slot past the row at the high end');
});

test('every slot built is a real slot, and never duplicated', () => {
  for (let active = 0; active < PAGES; active++) {
    for (const pinned of [[], [0], [7], [0, 7], [active, active + 1]]) {
      const built = slots(active, pinned);
      assert.equal(new Set(built).size, built.length, `duplicate slot: ${built}`);
      for (const s of built) assert.ok(s >= 0 && s < SLOT_COUNT, `slot ${s} is outside the row`);
      assert.equal(built.join(','), [...built].sort((a, b) => a - b).join(','), 'ascending');
    }
  }
});

test('a move always keeps the page under the finger mounted', () => {
  // For every page, every destination: the slot the row rests on before the move
  // is built throughout, so no page can slide away blank.
  for (let from = 0; from < PAGES; from++) {
    const rest = from + FIRST;
    for (let to = 0; to < PAGES; to++) {
      if (to === from) continue;
      const built = slots(to, [rest, to + FIRST]);
      assert.ok(built.includes(rest), `moving ${from} -> ${to} dropped the departing slot ${rest}`);
      assert.ok(built.includes(to + FIRST), `moving ${from} -> ${to} dropped the arriving slot`);
    }
  }
});
