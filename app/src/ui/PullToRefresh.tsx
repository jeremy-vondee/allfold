/* Allfold — pull-to-refresh.

   Dragging the screen down from the very top re-pulls the FX rates and the
   instrument quotes, so the figures in front of the user are current the moment
   they ask. It is the same refresh the rate note's retry does, given a gesture.

   Why this is not just a `RefreshControl`. On native it is: the platform's own
   control is the real thing and is used as-is. On web it is not — react-native-web
   ships a `RefreshControl` that renders a plain View and ignores `refreshing`
   and `onRefresh` entirely, so the native control is a no-op there. And RNW's
   `ScrollView` overrides the touch props it is handed (see its render), so the
   gesture cannot be layered on with `PanResponder` either.

   So the web path listens to the scroll node's own DOM events. A native listener
   fires before React's delegated one, and calling `stopPropagation` on the
   release keeps React — and the scroll responder — from also seeing the pull.
   `touchmove` is left passive, so the list still scrolls normally; a pull is
   only *armed* when the finger lands while the content is already at the top.

   The pull is deliberately not routed through `useReducedMotion`: reduced motion
   is about decorative animation, not a disabled refresh, and the only motion
   here is a spinner the user asked for by pulling. */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet, View,
  type ScrollViewProps,
} from 'react-native';

import { useTheme } from './ThemeProvider';

/** How far the finger must travel before the release refreshes. */
const TRIGGER = 64;
/** The most the pull indicator grows, so a long drag does not run off screen. */
const MAX_PULL = 72;
/** How far the content is pushed while refreshing, and the indicator's size. */
const REFRESH_H = 48;

type Props = {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
} & Omit<ScrollViewProps, 'refreshControl' | 'children'>;

export function PullToRefresh({ onRefresh, children, ...rest }: Props) {
  const { palette: p } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const [pull, setPull] = useState(0);

  const refreshingRef = useRef(false);
  refreshingRef.current = refreshing;

  const run = () => {
    if (refreshingRef.current) return;
    setRefreshing(true);
    setPull(REFRESH_H);
    // Hold the spinner until the app says the figures are current, then let the
    // indicator go. A rejection still ends it, so a failed pull cannot stick.
    onRefresh()
      .catch(() => undefined)
      .finally(() => {
        setRefreshing(false);
        setPull(0);
      });
  };
  const runRef = useRef(run);
  runRef.current = run;

  const pulling = useRef(false);
  const startY = useRef(0);

  // A pull is a pointer gesture, and a desktop browser sends a mouse, not a
  // touch. Read the coordinate from whichever event arrived so one pair of
  // handlers covers both; the pull logic below is identical either way.
  const pointY = (e: TouchEvent | MouseEvent) =>
    'touches' in e ? (e.touches[0]?.clientY ?? e.changedTouches[0].clientY) : e.clientY;

  // Stable DOM handlers, created once, so a re-render never churns the listeners.
  const handlers = useRef({
    start: (e: TouchEvent | MouseEvent) => {
      if (refreshingRef.current) return;
      const el = e.currentTarget as HTMLElement | null;
      // Only from the very top: a pull that begins mid-list is a scroll.
      if (!el || el.scrollTop > 0) return;
      pulling.current = true;
      startY.current = pointY(e);
    },
    move: (e: TouchEvent | MouseEvent) => {
      if (!pulling.current || refreshingRef.current) return;
      const dy = pointY(e) - startY.current;
      const h = dy > 0 ? Math.min(MAX_PULL, dy * 0.5) : 0;
      // Only re-render when the height moves a noticeable step, so a drag does
      // not repaint the whole screen on every pixel of movement.
      setPull((prev) => (Math.abs(prev - h) >= 8 || (h === 0 && prev !== 0) ? h : prev));
    },
    end: (e: TouchEvent | MouseEvent) => {
      if (!pulling.current) return;
      pulling.current = false;
      const dy = pointY(e) - startY.current;
      if (!refreshingRef.current && dy >= TRIGGER) {
        // This was a pull, not a tap: keep the release from reaching React.
        e.stopPropagation();
        runRef.current();
        return;
      }
      setPull(0);
    },
    // A mouse can leave the node before it is released, which would strand the
    // indicator open; drop the pull rather than let it hang.
    abandon: () => {
      if (!pulling.current) return;
      pulling.current = false;
      setPull(0);
    },
  }).current;

  const setNode = useCallback(
    (node: unknown) => {
      if (Platform.OS !== 'web') return;
      const el = (node as { node?: HTMLElement } | HTMLElement | null);
      const dom = (el && 'addEventListener' in (el as object) ? el : (el as { node?: HTMLElement })?.node) as HTMLElement | null | undefined;
      if (!dom?.addEventListener) return;
      dom.addEventListener('touchstart', handlers.start, { passive: true });
      dom.addEventListener('touchmove', handlers.move, { passive: true });
      dom.addEventListener('touchend', handlers.end, { passive: false });
      dom.addEventListener('mousedown', handlers.start);
      dom.addEventListener('mousemove', handlers.move);
      dom.addEventListener('mouseup', handlers.end);
      dom.addEventListener('mouseleave', handlers.abandon);
    },
    [handlers],
  );

  const indicator = refreshing ? REFRESH_H : pull;

  return (
    <View style={s.wrap}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        {...rest}
        ref={setNode}
        refreshControl={
          Platform.OS === 'web' ? undefined : (
            <RefreshControl refreshing={refreshing} onRefresh={() => runRef.current()} tintColor={p.text3} />
          )
        }
      >
        {children}
      </ScrollView>
      {indicator > 0 ? (
        <View pointerEvents="none" style={[s.indicator, { height: indicator }]}>
          <ActivityIndicator size="small" color={p.text3} />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1 },
  /* Sits over the top of the scroll body rather than inside it, so showing it
     never shifts the content the user is looking at. */
  indicator: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
});
