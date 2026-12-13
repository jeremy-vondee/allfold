/* Allfold — opening a notice where it points.

   A notice tapped in the phone's notification bar must land on the thing it
   names, not on the app's front door: a budget that has gone over opens that
   budget, a matured deposit opens that holding.

   Two pieces, split on purpose:

   - `captureNoticeTaps` listens to the OS and is mounted **outside the lock
     gate**, because a tap is most likely to arrive while the app is locked —
     auto-lock drops the key after a minute in the background, which unmounts
     everything below the gate, and a listener living there would be gone at
     exactly the moment it was needed. It parks the route.
   - `useNoticeTaps` lives inside the app, where navigation exists. It takes the
     parked route when it mounts and navigates to each one that arrives after.

   The route is remembered by *notification identifier*, so the cold-start
   replay (`getLastNotificationResponseAsync`) opens the tapped notice once and
   does not re-open it on every later launch. */

import { useEffect, useRef } from 'react';

import { logDiagnostic } from '../logic/diagnostics';
import { parseNoticeRoute } from '../logic/noticeRoute';
import type { KeyValueStore } from '../logic/storage';
import { listenForTaps } from './notify';
import { useNav, type Route, type Tab } from '../state/nav';

/** The last route the OS handed us, waiting for a screen to take it. */
let pending: string | null = null;
const listeners = new Set<(route: string) => void>();

function take(route: string): void {
  pending = route;
  logDiagnostic('notice-tap', `received ${route}`);
  for (const l of listeners) l(route);
}

/** Mounted above the lock gate: the OS listener must outlive a lock. */
export function useNoticeTapListener(store?: KeyValueStore): void {
  useEffect(() => {
    return listenForTaps((route) => take(route), store);
  }, [store]);
}

/** Mounted with the app: turns a route into a tab and a pushed screen. */
export function useNoticeTaps(): void {
  const nav = useNav();
  // A ref, so the subscription is made once: the nav object is rebuilt on every
  // navigation, and re-subscribing on each one would drop a tap mid-flight.
  const navRef = useRef(nav);
  navRef.current = nav;

  useEffect(() => {
    const open = (route: string) => {
      const target = parseNoticeRoute(route);
      if (!target) {
        logDiagnostic('notice-tap', `unreadable route ${route}`);
        return;
      }
      const n = navRef.current;
      const tab: Tab = target.type === 'holding' ? 'invest' : 'budgets';
      const screen: Route =
        target.type === 'holding'
          ? { name: 'holding', id: target.id }
          : target.type === 'budget'
            ? { name: 'editBudget', id: target.id }
            : target.type === 'planned'
              ? { name: 'editPlanned', id: target.id }
              : target.type === 'debt'
                ? { name: 'debt', id: target.id }
                : { name: 'editGoal', id: target.id };
      n.setTab(tab);
      n.push(screen);
      logDiagnostic('notice-tap', `opened ${target.type}:${target.id}`);
    };

    listeners.add(open);
    // A tap that arrived while the app was locked was parked; take it now.
    if (pending) {
      const route = pending;
      pending = null;
      open(route);
    }
    return () => {
      listeners.delete(open);
    };
  }, []);
}
