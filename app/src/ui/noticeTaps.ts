/* Allfold — opening a notice where it points.

   A notice tapped in the phone's notification bar must land on the thing it
   names, not on the app's front door: a budget that has gone over opens that
   budget, a matured deposit opens that holding. The route rides on the notice
   (`logic/noticeRoute.ts`); this turns it into a tab and a pushed screen.

   The last cold-start response is replayed by `listenForTaps`, so the same
   response can arrive twice. It is remembered by the route *and* the moment: a
   repeat within a few seconds is the replay, while a genuine second tap arrives
   after the user has been in the app. */

import { useEffect, useRef } from 'react';

import { parseNoticeRoute } from '../logic/noticeRoute';
import { listenForTaps } from './notify';
import { useNav, type Route, type Tab } from '../state/nav';

const REPLAY_MS = 4000;

export function useNoticeTaps(): void {
  const nav = useNav();
  // A ref, so the subscription is made once: the nav object is rebuilt on every
  // navigation, and re-subscribing on each one would drop a tap mid-flight.
  const navRef = useRef(nav);
  navRef.current = nav;

  useEffect(() => {
    let last: { route: string; at: number } | null = null;
    return listenForTaps((route) => {
      const target = parseNoticeRoute(route);
      if (!target) return;
      const now = Date.now();
      if (last && last.route === route && now - last.at < REPLAY_MS) return;
      last = { route, at: now };

      const n = navRef.current;
      const tab: Tab = target.kind === 'holding' ? 'invest' : 'budgets';
      const screen: Route =
        target.kind === 'holding'
          ? { name: 'holding', id: target.id }
          : target.kind === 'budget'
            ? { name: 'editBudget', id: target.id }
            : target.kind === 'planned'
              ? { name: 'editPlanned', id: target.id }
              : { name: 'editGoal', id: target.id };
      n.setTab(tab);
      n.push(screen);
    });
  }, []);
}
