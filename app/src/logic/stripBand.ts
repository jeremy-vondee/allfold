/* The horizontal title strip's ring arithmetic.

   The strip is three identical copies of the page titles, and the one under the
   bar is the one that goes bold. That makes the offset a position on a ring with
   three positions, and every writer — the initial placement, the follower that
   tracks the pager, and the scroll handler — has to fold its offset into the same
   band or they disagree about which copy is under the bar.

   They did disagree. `place` rested in the middle copy and the follower rested a
   copy away, so after a wrap the bold title was drawn 576px off-screen and the
   title under the bar stayed grey. Separately the band was half a title too wide
   at each end, leaving a stretch where the rounded centre fell into the last copy
   and *no* title was highlighted.

   Kept out of the screen so it can be unit-tested: this arithmetic broke twice and
   a source scan cannot catch a rounding error. Pure, no React, no DOM. */

/** Width of one title cell. Fixed on purpose — a bold title changes its width, and
 *  re-measuring mid-gesture stalled the highlight for a frame.
 *
 *  Fixed cells are what makes the travel arithmetic exact, but they leave the chip
 *  the same size for every title. The titles are not: measured in the app's own
 *  face at 15px, `Assets` inks 44.4px and `Summary` 66.5px. A chip sized to the
 *  cell is therefore 8.8px clear of one title's ink and 19.8px clear of another's,
 *  which reads as the chip not fitting — see `chipWidthFor`. */
export const SPACING = 96;

/** Clear space between a title's ink and the edge of the chip that surrounds it.
 *  Enough that a descender or an accent does not touch the pill, and the same for
 *  every title, which is the whole point.
 *
 *  10.5 rather than a rounder number because it is the largest pad at which *all
 *  six* titles fit under `CHIP_MAX` without any of them being capped: at 11 the
 *  three longest (`Spending`, `Summary`, `Cashflow`) hit the cap and their
 *  clearance drops to 10.8px, which reintroduces the unevenness by the back door.
 *  tests/stripBand.test.mjs asserts the uniformity against the measured inks. */
export const CHIP_PAD = 10.5;

/** The narrowest a chip may be, so a one-word title still reads as a chip rather
 *  than a tight box around its letters. */
export const CHIP_MIN = 64;

/** The widest a chip may be. A chip wider than its own cell would overlap the
 *  neighbouring titles, and cells are the unit of travel, so it cannot. */
export const CHIP_MAX = SPACING - 8;

/** How wide the chip should be to sit neatly around a title whose ink is
 *  `inkWidth` wide.
 *
 *  Clamped at both ends: below `CHIP_MIN` a short title gets a chip that hugs its
 *  letters too closely, and above `CHIP_MAX` the chip would run into the titles
 *  either side. A title too wide to fit even at `CHIP_MAX` keeps the maximum and
 *  the caller lets the text ellipsize — better a truncated chip than an overlapping
 *  one. */
export function chipWidthFor(inkWidth: number): number {
  const wanted = inkWidth + CHIP_PAD * 2;
  return Math.min(CHIP_MAX, Math.max(CHIP_MIN, wanted));
}

export interface StripRing {
  /** How many distinct titles there are. */
  pages: number;
  /** How many times the row is tiled. Three: one either side of the middle copy. */
  copies?: number;
}

const copiesOf = (r: StripRing) => r.copies ?? 3;

/** The width of one full copy of the row — how far a rebase jumps. */
export function ringWidth(r: StripRing): number {
  return r.pages * SPACING;
}

/** The leftmost offset at which the *rounded* centre still lands in the middle
 *  copy.
 *
 *  `centreIndex` rounds, so the band has to stop where rounding tips over. It is
 *  exactly one copy wide and starts a half cell before the middle copy's first
 *  title is centred, which is the point at which `centreIndex` still rounds back
 *  into it. Being wider is what left a stretch with no highlighted title. */
export function bandLow(r: StripRing, viewWidth: number): number {
  return ringWidth(r) - viewWidth / 2;
}

/** Fold an offset into the band the middle copy occupies.
 *
 *  The copies are identical, so a fold is a scroll that cannot be seen. This is a
 *  modulo rather than a single comparison each way: a fling can move the row
 *  further than one copy between two scroll events, and a one-copy fold then left
 *  the row outside the band — where no title is in the rest copy and none goes
 *  bold. Folding by the remainder puts any offset in-band in one step, and being
 *  a modulo it is idempotent, which `onScroll` relies on (it folds every event). */
export function rebase(r: StripRing, viewWidth: number, x: number): number {
  const rw = ringWidth(r);
  const low = bandLow(r, viewWidth);
  const into = (((x - low) % rw) + rw) % rw;
  return low + into;
}

/** Where the row rests with tiled title `idx` under the bar. The one definition
 *  of "under the bar", so the three writers cannot disagree about it. */
export function restAt(r: StripRing, viewWidth: number, idx: number): number {
  return rebase(r, viewWidth, idx * SPACING - viewWidth / 2 + SPACING / 2);
}

/** The title index under the bar's centre, as a float — the fractional part says
 *  how far between two titles the strip sits. */
export function floatIndex(viewWidth: number, x: number): number {
  return (x + viewWidth / 2) / SPACING - 0.5;
}

/** The nearest whole title index to the bar's centre. */
export function centreIndex(viewWidth: number, x: number): number {
  return Math.round(floatIndex(viewWidth, x));
}

/** Which tile of the row the centred title belongs to, and which page it is.
 *
 *  A tiled index only means a page modulo the ring; `idx % pages` is the page and
 *  `idx / pages` (floored) is the copy. The bold style is keyed to the middle copy,
 *  so this is the answer to "is the title under the bar the one that is styled". */
export function pageOf(r: StripRing, idx: number): { copy: number; page: number } {
  const page = ((idx % r.pages) + r.pages) % r.pages;
  const copy = Math.floor(idx / r.pages);
  return { copy, page };
}

/** The tiled index of page `p` in copy `c`. */
export function tiledIndex(r: StripRing, page: number, copy: number): number {
  return copy * r.pages + page;
}

/** The copy the bold style is keyed to — the middle one. */
export function restCopy(r: StripRing): number {
  return Math.floor(copiesOf(r) / 2);
}

/** Every offset in the band lands the centred title in the rest copy. This is the
 *  invariant the whole strip depends on, and the one that was broken. */
export function isInRestCopy(r: StripRing, viewWidth: number, x: number): boolean {
  const folded = rebase(r, viewWidth, x);
  const { copy } = pageOf(r, centreIndex(viewWidth, folded));
  return copy === restCopy(r);
}

/** Which page slots a pager should build: the active page, its two neighbours,
 *  plus any slot pinned while the row is in flight.
 *
 *  The window alone is not enough during a move, because the row is visible on a
 *  slot the window may no longer cover. A tap sets the destination page at once
 *  (the strip and the chip must show where it is going), and that moves the
 *  window to the far end of the ring — leaving the slot the user is actually
 *  looking at outside it. Measured: tapping Summary from Balance committed
 *  `page = 0`, so the window became slots 0..2 while the row sat on slot 6, and
 *  slot 6 unmounted and painted **blank** for the whole flight. That blank page
 *  sliding away is the "chunky" transition.
 *
 *  So the caller pins every slot that must stay mounted until the row settles:
 *  the slot it is leaving and the copy it is travelling to. Pinning is additive
 *  and de-duplicated, never a replacement for the window, so a pinned slot that
 *  is already in the window costs nothing.
 *
 *  `slots` is the length of the pager's row, which is one copy of the pages with
 *  one extra at each end (`pages + 2`), not the three copies the strip tiles. It
 *  is a parameter because the row length is the pager's geometry and this
 *  function must not assume it.
 *
 *  Returns slot indices in ascending order. Pure, so the rule is testable and the
 *  screen cannot get the mount set wrong twice. */
export function builtSlots(
  slots: number,
  active: number,
  first: number,
  pinned: readonly number[] = [],
): number[] {
  const anchor = active + first;
  const wanted = [anchor - 1, anchor, anchor + 1, ...pinned];
  const seen = new Set<number>();
  for (const slot of wanted) {
    if (slot >= 0 && slot < slots) seen.add(slot);
  }
  return [...seen].sort((a, b) => a - b);
}
