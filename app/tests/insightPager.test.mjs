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

test('a move builds both the slot it leaves and the copy it travels to', () => {
  // The row is visibly on the departing slot for the whole flight, and `page`
  // moves to the destination the moment the tap starts — so the build window
  // swings to the far end of the ring and leaves the departing slot outside it.
  // Dropping it unmounted the page under the finger and it slid away blank, which
  // is the chunky Balance -> Summary wrap.
  //
  // The mount set is decided by `builtSlots` (unit-tested in stripBand.test.mjs);
  // this checks the screen actually feeds it both ends rather than only the copy.
  assert.match(src, /const pinned = \[fromSlot, jumpSlot\]/,
    'both ends of an in-flight move must be pinned');
  assert.match(src, /setFromSlot\(Math\.round\(from\)\)/,
    'the slot being left must be recorded when a move starts');
  assert.match(src, /builtSlots\(slots\.length, windowActive, FIRST, pinned\)/,
    'the build set must come from the tested rule, not an inline comparison');
});

test('the swipe wrap pins the departing slot too, not just the tap path', () => {
  // A swipe reaches `onScroll`'s wrap branch without `goTo`, so it never recorded
  // a departing slot. Fixing only the tap path left a real touch swipe blanking
  // half the screen for 35 frames — measured, while every tap test passed.
  const wrap = src.slice(src.indexOf('const wrapTo = i === 0'), src.indexOf('}, SETTLE_MS);'));
  assert.match(wrap, /setJumpSlot\(i\)/, 'the arriving copy must be built');
  assert.match(wrap, /setFromSlot\(i === LAST_SLOT \? i - 1 : i \+ 1\)/,
    'the neighbour being dragged away must stay built');
});

test('the build window follows the row while it is in flight', () => {
  // Anchoring the window on the destination mounted three heavy pages at the far
  // end of the ring in one commit (55-107ms blocking), which stalled the slide.
  // Anchored on the departing slot, everything the flight needs is already
  // mounted and the move costs no mounts.
  assert.match(src, /const windowActive = fromSlot === null \? page : Math\.max\(0, fromSlot - FIRST\)/,
    'the window must follow the slot the row is on, not the page it is going to');
});

test('the chip is pinned outside the scroller, so it cannot be mistimed', () => {
  // The chip sits at the bar's centre and the titles flow past it, so its screen
  // position is the same at every scroll offset. It used to be inside the row with
  // a `pillX` that cancelled the scroll exactly — correct arithmetic, two frames.
  // When a rebase corrected the scroll by a whole copy the chip rendered at the
  // pre-correction position for one frame (measured: a 580px jump on Summary to
  // Balance). Pinned outside the scroller there is nothing to keep in step.
  const strip = src.slice(src.indexOf('function PageStrip'), src.indexOf('/** One page:'));
  assert.doesNotMatch(strip, /pillX/, 'no animated position to keep in step');
  // The wrapper renders it, before the ScrollView opens — so it is a sibling of
  // the scrolling row, not a child of it.
  const pillAt = strip.indexOf('s.stripPill');
  const scrollerAt = strip.indexOf('<ScrollView');
  assert.ok(pillAt > -1, 'the chip is drawn at all');
  assert.ok(pillAt < scrollerAt, 'the chip is rendered by the wrapper, not the scrolling row');
  assert.match(src, /stripPill: \{[\s\S]{0,240}?left: '50%'/,
    'and it is centred on the bar');
});

test('the chip and the bold title follow the same band', () => {
  // The row is three copies of six titles and `copy === 1 && i === active` is
  // what goes bold, so the strip has to come to rest with the middle copy under
  // the bar. `place`, the `follow` listener and `onScroll` each computed their
  // own band and two of them rested in copy 0: a wrap landed there, the bold
  // Balance was drawn 576px off-screen, and the title under the chip stayed
  // grey. The arithmetic now lives in `logic/stripBand.ts` and is tested there
  // as arithmetic (tests/stripBand.test.mjs) — a rounding error is invisible to
  // a source scan, which is how it survived the first two attempts.
  assert.match(src, /const restAt = \(idx: number\) => stripRestAt\(ring, viewW\.current, idx\);/,
    'one rest position, not three');
  assert.match(src, /const x = restAt\(P \+ active\);/, 'place() rests through restAt');
  assert.match(src, /const x = restAt\(idx\);/, 'the settle snap rests through restAt');
  assert.match(src, /const rebase = \(x: number\) => stripRebase\(ring, viewW\.current, x\);/,
    'follow() and onScroll() fold through the same rebase');
  // Every page must land in the middle copy, where the bold style applies.
  assert.match(src, /const on = copy === 1 && i === active;/, 'bold is keyed to the middle copy');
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

test('the measuring layer is hidden from screen readers', () => {
  // The bold ink of each title is measured in an invisible copy of the row. That
  // copy is laid out, so its text is real text — a screen reader would read every
  // title twice without hiding it. `aria-hidden` is the cross-platform prop;
  // `accessibilityElementsHidden` is native-only and react-native-web drops it,
  // which left the layer readable on the web build (verified in the browser:
  // aria-hidden="true" lands, accessibilityElementsHidden sets no attribute). This
  // asserts the prop that actually works rather than the one that reads as though
  // it should.
  const at = src.indexOf('style={s.stripMeasure}');
  assert.ok(at > -1, 'the measuring layer is rendered');
  // The props sit between the tag that opens the layer and the style that names it.
  const open = src.lastIndexOf('<View', at);
  const props = src.slice(open, at);
  assert.match(props, /\baria-hidden\b/, 'the measuring layer is aria-hidden');
  assert.doesNotMatch(props, /accessibilityElementsHidden/,
    'and not the native-only prop, which the web build ignores');
  // Invisible but laid out: `display: none` would measure zero, so the hiding has
  // to be opacity.
  assert.match(src, /stripMeasure: \{[^}]*opacity: 0/, 'hidden by opacity, so it still measures');
});

test('the side margin is split in half, so every horizontal gap is one `pad`', () => {
  // Both extremes were shipped and both were wrong. The whole inset on the page
  // content left a `2 x pad` channel of bare background between two cards
  // mid-slide (36px, full height, both themes) — the "black stripe between
  // Summary and Balance". The whole inset on the pager then welded the cards into
  // one full-bleed slab: measured mid-swipe, card A ran [-112, 242] and card B
  // [242, 596] in a 420px viewport — no gutter, and neither card had a side
  // margin while the finger was down.
  //
  // Halved, a card sits `metric.pad` from the frame at rest and `metric.pad` from
  // its neighbour mid-slide: the same number at every point of the gesture.
  const content = src.match(/content: \{([^}]*)\}/);
  assert.ok(content, 'the page content style exists');
  assert.match(content[1], /paddingHorizontal: metric\.pad \/ 2/,
    'the page carries half the inset, so two pages leave exactly one `pad` between cards');
  assert.doesNotMatch(content[1], /paddingHorizontal: metric\.pad,/,
    'and not the whole inset, which reopens the `2 x pad` channel');

  const pager = src.match(/pagerWrap: \{([^}]*)\}/);
  assert.ok(pager, 'the pager wrapper style exists');
  assert.match(pager[1], /marginHorizontal: metric\.pad \/ 2/,
    'the pager carries the other half');
  assert.doesNotMatch(pager[1], /marginHorizontal: metric\.pad,/,
    'and not the whole inset, which welds the cards together mid-slide');
});

/* The forecast window must be anchored on the real day. `plannedFor` defaults
   `today` to the seed's demo day, and the screen used to take that default: the
   "next 30 days" list ran from the demo day while each row's day count read from
   the real today, so every row said "in -27 days" and the overdue ones were in
   a window labelled "Next 30 days". */
const budgets = readFileSync(join(here, '..', 'src', 'screens', 'BudgetsScreen.tsx'), 'utf8');

test('the forecast window is anchored on the real today, not the seed\'s', () => {
  assert.match(src, /plannedFor\(data, cur, data\.today\)/);
  assert.match(src, /plannedLater\(data, cur, data\.today\)/);
  assert.match(budgets, /plannedFor\(data, null, data\.today\)/);
});

test('a day count that has gone by says so, rather than "in -27 days"', () => {
  // The row's count is `daysUntil(next, data.today)`, which is negative for a
  // payment whose date has passed, and the copy printed the sign straight out.
  assert.match(src, /days ago/);
  assert.match(src, /'yesterday'/);
  assert.match(src, /d < 0/);
});
