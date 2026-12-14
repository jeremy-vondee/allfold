/* Which page slots the Insight pager should build.

   The pager is circular: its row is the six pages with a copy of the far page at
   each end, so a swipe off either end has somewhere to land. Only the page you
   are on and its two neighbours are built — the Outlook page's forecast list is
   heavy enough that building it while the user is still on Summary paid its
   whole cost before any swipe.

   Kept out of the screen so it can be unit-tested: getting the mount set wrong
   shows up as a blank page sliding away, which is a timing bug in a screenshot
   and invisible to a source scan. Pure, no React, no DOM. */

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
