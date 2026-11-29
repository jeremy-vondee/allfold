/* Allfold — keeping the field being typed into above the keyboard, on the web.

   Every editor in the app is a bottom sheet, so the field the user just tapped
   can be exactly where the soft keyboard opens. Two things have to happen:

   1. The sheet lifts by the keyboard's height, so its own bottom edge is not
      behind the keyboard (`useKeyboardOverlap`, used by `Sheet`).
   2. The focused field is scrolled into the part of the screen the keyboard
      leaves (`useRevealFocusedField`, installed once in `App.tsx` so it covers
      full screens as well as sheets).

   Native needs none of this. `KeyboardAvoidingView` computes the overlap from
   its own frame and the keyboard's screen position, and both platforms scroll a
   focused input into view inside a `ScrollView` themselves; on the web neither
   happens, which is why this seam exists and why it does nothing off the web. */

import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { keyboardOverlap, scrollDelta } from '../logic/keyboard';

/** Pixels the on-screen keyboard covers. Always 0 off the web. */
export function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const measure = () =>
      setOverlap(keyboardOverlap(window.innerHeight, viewport.height, viewport.offsetTop));

    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    measure();
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);

  return overlap;
}

/** The bottom edge of what the user can actually see, in viewport pixels.

    With a soft keyboard open, `visualViewport` is the only thing that shrinks —
    `innerHeight` keeps reporting the full layout window — so this, not
    `innerHeight`, is where the keyboard starts. */
function visibleBottom(): number {
  const viewport = window.visualViewport;
  return viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
}

/** The nearest ancestor that can scroll this field into view. */
function scrollerFor(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return null;
}

function revealFocused(): void {
  const el = document.activeElement as HTMLElement | null;
  if (!el || typeof el.getBoundingClientRect !== 'function') return;
  const delta = scrollDelta(el.getBoundingClientRect().bottom, visibleBottom());
  if (delta <= 0) return;
  const scroller = scrollerFor(el);
  if (scroller) scroller.scrollTop += delta;
  else window.scrollBy(0, delta);
}

/** Scroll the focused field clear of the keyboard, wherever it is.

    Installed once for the whole app, because a field can be under the keyboard
    on any screen — a sheet is just the case where it is most likely. Two
    triggers, both needed: a field focused *after* the keyboard is already up
    fires only `focusin`, and a field focused before it (the usual order — tap,
    then the keyboard animates in) fires only the viewport resize. The short
    delay is one layout, so the new padding and the keyboard's own scroll have
    landed before the measurement is taken. */
export function useRevealFocusedField(): void {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const schedule = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(revealFocused, 120);
    };

    document.addEventListener('focusin', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('focusin', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, []);
}
