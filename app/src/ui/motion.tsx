/* Allfold — motion.

   The prototype sets one speed on every transition, and this carries the same
   idea into the app: a short, restrained fade-and-rise when the thing in front
   of the user changes, and a figure that settles into its new value instead of
   jumping. Nothing here delays a number or blocks a tap — motion is a hint that
   something moved, and the value is readable the instant it is rendered.

   Every animation is dropped when the user has asked the system for reduced
   motion (`useReducedMotion`, `ui/a11y.ts`). When reduced, a change still lands
   in full — it simply arrives without the transition. That is the whole point:
   reduced motion is about the movement, never about the content.

   The animations use the JS driver (`useNativeDriver: false`) because the web
   build is the primary target and the native driver is a no-op there; the same
   code then behaves identically on a device, which matters more here than the
   last few frames of smoothness on a 60fps list. */

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { motion } from './theme';
import { useReducedMotion } from './a11y';

/** An opacity that runs 0 → 1 whenever `trigger` changes identity.

    The first value is not animated: the very first paint shows the content at
    full opacity, so a screen is never caught half-faded on open. Only a *change*
    of `trigger` replays the fade, which is what a tab switch or a pushed screen
    is. */
export function useEnter(trigger: unknown): Animated.Value {
  const reduce = useReducedMotion();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;

  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduceRef.current) {
      v.setValue(1);
      return;
    }
    v.setValue(0);
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: motion.speed,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [trigger, v]);

  return v;
}

/** Fades and lifts its children when `trigger` changes.

    Used around a screen's body so switching tab, or pushing a screen and coming
    back, reads as a change of place rather than an instant swap. The lift is
    small (8px) — enough to feel like the content rose into place, not enough to
    draw the eye to the movement itself. */
export function ScreenFade({
  trigger,
  children,
  style,
}: {
  trigger: unknown;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useEnter(trigger);
  return (
    <Animated.View
      style={[
        s.fill,
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** The value behind a page turn: 0 at the start of the move, 1 at rest.

    A page turn is directional — the hint has to say which way the user went, so
    a step forward enters from the right and a step back from the left, and a
    wrap (last → first) counts as forward. `dir` is read during render, so the
    first painted frame of the new page already leans the right way; the reset to
    0 happens in a layout effect, before the browser paints, or the new page
    would flash at rest and then jump back to slide in.

    Returned as a hook rather than a wrapper because the page's name and its
    body live in different parents — both need the same value or the title
    arrives before the content. */
export function usePageTurn(index: number, count: number): { value: Animated.Value; dir: 1 | -1 } {
  const reduce = useReducedMotion();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;

  const value = useRef(new Animated.Value(1)).current;
  const prev = useRef(index);
  const dir = useRef<1 | -1>(1);

  if (prev.current !== index) {
    const forward = (index - prev.current + count) % count <= count / 2;
    dir.current = forward ? 1 : -1;
  }

  useLayoutEffect(() => {
    if (prev.current === index) return;
    prev.current = index;
    if (reduceRef.current) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    const anim = Animated.timing(value, {
      toValue: 1,
      duration: motion.speed,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [index, value]);

  return { value, dir: dir.current };
}

/** The style a page turn applies: a fade plus a short slide from the side the
    page came from. */
export function turnStyle(turn: { value: Animated.Value; dir: 1 | -1 }) {
  return {
    opacity: turn.value,
    transform: [
      { translateX: turn.value.interpolate({ inputRange: [0, 1], outputRange: [turn.dir * 26, 0] }) },
    ],
  };
}

/** A fraction (0–1) that eases to its new value when the value changes.

    Initialised to the value it is first given, so a figure appears at its
    correct size and only *changes* are animated — a budget bar does not grow
    from empty every time the screen opens, it grows when the spend behind it
    changes. */
export function useEasedFraction(value: number): Animated.Value {
  const reduce = useReducedMotion();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;

  const v = useRef(new Animated.Value(value)).current;

  useEffect(() => {
    if (reduceRef.current) {
      v.setValue(value);
      return;
    }
    const anim = Animated.timing(v, {
      toValue: value,
      duration: motion.figure,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [value, v]);

  return v;
}

const s = StyleSheet.create({
  fill: { flex: 1 },
});
