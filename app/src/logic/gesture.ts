/* Allfold — the rule behind dragging a bottom sheet down to dismiss.

   A sheet's whole surface is the target, not just its grab handle. But the body
   of a sheet is usually a scrolling form, so a downward drag there is ambiguous:
   it could be pulling the sheet down, or it could be scrolling the form back up
   to its start. The two are told apart by where the drag begins, never by a
   global "is the form at the top" flag read at release — that is the bug that
   once stopped the header closing a scrolled sheet.

   Kept here, pure, because both platforms must agree: the web path asks this of
   a DOM drag, the native one of a `PanResponder` move. Two copies of the rule
   drifted apart once already and the sheet only dragged by its header on a
   phone. */

/** The least vertical travel that counts as a drag rather than a tap. */
const CLAIM_PX = 6;

/** Whether a drag that began on a sheet's body should pull the sheet down.

    `dy`/`dx` are the gesture's travel so far. `scrolledAway` is true when the
    form under the finger is already scrolled past its top, where a downward
    drag is that form scrolling back up and must be left alone. */
export function claimsSheetDrag(dy: number, dx: number, scrolledAway: boolean): boolean {
  if (scrolledAway) return false;
  if (dy <= CLAIM_PX) return false;
  return Math.abs(dy) > Math.abs(dx);
}
