/* Allfold — accessibility helpers.

   Small, dependency-free utilities that make the app respect the user's own
   settings rather than assuming everyone wants motion and a mouse. */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** True when the user has asked the system to reduce motion.

    Honoured so that a vestibular-disorder user does not get the sheet slide and
    the card press-scale. It is a live query on the web — the preference can
    change while the app is open — and always false on native, where the
    platform already suppresses its own animations and the value is only read for
    our own transitions. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    // `addEventListener` is the modern API; Safari before 14 only has the
    // deprecated `addListener`, so fall back to it rather than throwing.
    if (mq.addEventListener) mq.addEventListener('change', on);
    else mq.addListener(on);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', on);
      else mq.removeListener(on);
    };
  }, []);

  return reduced;
}
