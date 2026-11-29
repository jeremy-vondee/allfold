/* Allfold — keeping the field being typed into above the keyboard.

   Every editor in the app is a bottom sheet, so the field the user just tapped
   can be exactly where the soft keyboard opens. Two things have to happen:

   1. The sheet lifts by the keyboard's height, so its own bottom edge is not
      behind the keyboard (`useKeyboardOverlap`, used by `Sheet`).
   2. The focused field is scrolled into the part of the screen the keyboard
      leaves (`useRevealFocusedField`, installed once in `App.tsx` so it covers
      full screens as well as sheets).

   The platforms report the keyboard in different currencies, which is why the
   arithmetic lives in `logic/keyboard.ts` and this file only wires it up:

   - A device says how tall the keyboard is (`Keyboard` events) and may *also*
     have resized the window for it, so `nativeOverlap` subtracts whatever the
     container has already given up.
   - The web says nothing directly: a soft keyboard does not change
     `window.innerHeight`, only `visualViewport` shrinks, so `keyboardOverlap`
     reads the difference.

   `KeyboardAvoidingView` is deliberately not used. Inside a `Modal` on Android
   it is unreliable — the sheet lives in a separate window that does not always
   resize — and on the web it is a no-op, so it covered only part of the cases.
   One measured number drives both platforms instead. */

import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

import { keyboardOverlap, nativeOverlap, scrollDelta } from '../logic/keyboard';

/** Pixels the keyboard covers of `containerHeight`, on any platform.

    `containerHeight` is the sheet's own height as laid out (`onLayout`); it is
    what tells the device path whether the window has already made room. */
export function useKeyboardOverlap(containerHeight = 0): number {
  const [webOverlap, setWebOverlap] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const baseline = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const measure = () =>
      setWebOverlap(keyboardOverlap(window.innerHeight, viewport.height, viewport.offsetTop));

    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    measure();
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hidden = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    // The container's height with no keyboard on screen: the largest height seen
    // while the keyboard is down. A shrink caused by the keyboard — or a keyboard
    // event arriving before the layout has caught up — never becomes the
    // baseline, or the sheet would lift twice and leave a gap under it.
    if (keyboardHeight === 0 && containerHeight > baseline.current) baseline.current = containerHeight;
  }, [keyboardHeight, containerHeight]);

  if (Platform.OS === 'web') return webOverlap;
  return nativeOverlap(keyboardHeight, baseline.current, containerHeight);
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

/** Bring a freshly opened panel into view, on the web.

    The date wheels open *below* their field, and at the foot of a long form that
    put them past the bottom of the sheet — the user tapped Date and saw the top
    edge of a box, with the wheels under the fold. Nothing else brings them back:
    the field that opened the panel is a button, so the focus-reveal below never
    fires. The bottom edge is what matters, unless the panel is taller than the
    space it has, where its top edge is the only useful thing to align. */
export function revealElement(el: HTMLElement | null): void {
  if (!el || typeof el.getBoundingClientRect !== 'function' || typeof window === 'undefined') return;
  const scroller = scrollerFor(el);
  const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const limit = Math.min(view.bottom, visibleBottom()) - 12;
  const rect = el.getBoundingClientRect();
  const delta = rect.height >= limit - view.top ? rect.top - view.top - 8 : rect.bottom - limit;
  if (Math.abs(delta) < 1) return;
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
    landed before the measurement is taken. A device needs none of it: the
    platform scrolls a focused input into view inside a `ScrollView` itself. */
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
