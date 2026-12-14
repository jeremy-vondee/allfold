/* Which page slots the Insight pager builds, tested as arithmetic.

   Getting the mount set wrong shows up as a page sliding away blank, which is a
   timing bug: it is invisible to a source scan and only a screenshot or a real
   swipe catches it. The rule lives in `logic/stripBand.ts` so it can be
   exercised directly. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { builtSlots } from '../src/logic/stripBand.ts';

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
