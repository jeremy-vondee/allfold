/* Allfold — how much of the screen the on-screen keyboard covers.

   A bottom sheet is anchored to the bottom edge, which is exactly where the
   keyboard appears, so a field near the bottom of a form ends up underneath it:
   the figure is typed blind. The fix is to lift the sheet by the keyboard's
   height, and that height has to be worked out from the platform's own numbers.

   The web build is the one that needs the arithmetic here: a soft keyboard does
   not change `window.innerHeight`, but it does shrink `visualViewport`, and the
   viewport can also be scrolled (`offsetTop`) when the browser pans to reveal a
   field. What is covered is therefore the difference between the layout window
   and the part of it the visual viewport still shows. Native hands us the height
   directly (Keyboard events), so this module is only used by the web path.

   Pure and clock-free, so it is tested in `tests/keyboard.test.mjs`. */

/** Pixels of the layout window the keyboard hides.

    `windowHeight` is `window.innerHeight` (the layout viewport, unchanged by the
    keyboard); `viewportHeight` and `viewportOffsetTop` come from
    `window.visualViewport`. Anything that does not add up — a missing viewport,
    a value that is not a number — reports no overlap rather than a guessed one. */
export function keyboardOverlap(
  windowHeight: number,
  viewportHeight: number,
  viewportOffsetTop = 0,
): number {
  if (!Number.isFinite(windowHeight) || !Number.isFinite(viewportHeight)) return 0;
  const top = Number.isFinite(viewportOffsetTop) ? Math.max(0, viewportOffsetTop) : 0;
  return Math.max(0, Math.round(windowHeight - viewportHeight - top));
}

/** How far a scroller must move to bring a field above the keyboard.

    `fieldBottom` is the field's bottom edge and `visibleBottom` the last pixel
    the user can see (the keyboard's top edge when it is open). A field already
    clear needs no movement, and a little air is kept under it so the next line
    of the form is not flush against the keyboard. */
export function scrollDelta(fieldBottom: number, visibleBottom: number, air = 16): number {
  if (!Number.isFinite(fieldBottom) || !Number.isFinite(visibleBottom)) return 0;
  return Math.max(0, Math.ceil(fieldBottom - visibleBottom + air));
}

/** Pixels of the app's own window the keyboard hides, on a device.

    A device reports the keyboard's height directly, but the window may *also*
    have been resized for it — Android's `adjustResize` shrinks the Activity, and
    a sheet already anchored to the new bottom edge needs no padding at all.
    Padding both would lift the sheet twice and leave a keyboard-sized gap under
    it, so the part the window has already given up is subtracted: what is left
    is the part still hidden.

    `baselineHeight` is the container's height with no keyboard, `currentHeight`
    the height it reports now. */
export function nativeOverlap(
  keyboardHeight: number,
  baselineHeight: number,
  currentHeight: number,
): number {
  if (!Number.isFinite(keyboardHeight) || keyboardHeight <= 0) return 0;
  const shrank =
    Number.isFinite(baselineHeight) && Number.isFinite(currentHeight)
      ? Math.max(0, baselineHeight - currentHeight)
      : 0;
  return Math.max(0, Math.round(keyboardHeight - shrank));
}
