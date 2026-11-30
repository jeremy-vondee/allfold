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
    drag is that form scrolling back up and must be left alone.

    `nested` is true when the gesture began inside a scroller that lives *within*
    the body — a date wheel, a picker's list. That scroller owns the gesture
    whatever its own offset is, and however far down the sheet's form has been
    scrolled: a wheel resting on its first row sits at offset zero, and the form
    around it may be at the top too, so neither of the other two signals can tell
    the two apart. Without this the sheet claimed every downward drag on a wheel,
    so on a phone the wheel could not be turned down at all — the sheet slid
    instead. The web path finds the same thing by walking the ancestors for a
    scroller, but it can only see one that is scrolled away from its top, which
    is why the wheel worked in a browser and not on a device. */
export function claimsSheetDrag(dy: number, dx: number, scrolledAway: boolean, nested = false): boolean {
  if (nested) return false;
  if (scrolledAway) return false;
  if (dy <= CLAIM_PX) return false;
  return Math.abs(dy) > Math.abs(dx);
}
