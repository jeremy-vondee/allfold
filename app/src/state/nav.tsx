/* Allfold — navigation state.

   The prototype has five tabs, a centre add button, and pushed screens (a wallet,
   an account, a holding, a currency). That is a small enough graph to model
   directly rather than pull in a navigation library — a router would add a
   dependency and a config file for four routes.

   Modelled as data: the current tab plus an optional pushed route. A route
   carries a name and an id, exactly as the prototype's S.route does, so the two
   read the same. */

import { createContext, useContext, useMemo, useState } from 'react';
import React from 'react';

export type Tab = 'wallets' | 'invest' | 'budgets' | 'reports' | 'settings';

export type Route =
  | { name: 'wallet'; id: string }
  | { name: 'account'; id: string }
  | { name: 'holding'; id: string }
  | { name: 'currency'; id: string };

interface Nav {
  tab: Tab;
  route: Route | null;
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  back: () => void;
}

const Ctx = createContext<Nav | null>(null);

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabState] = useState<Tab>('wallets');
  const [route, setRoute] = useState<Route | null>(null);

  const value = useMemo<Nav>(
    () => ({
      tab,
      route,
      // Switching tabs clears the pushed route: landing on a tab and still being
      // inside a wallet from the other tab would be disorienting.
      setTab: (t) => {
        setRoute(null);
        setTabState(t);
      },
      push: (r) => setRoute(r),
      back: () => setRoute(null),
    }),
    [tab, route],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNav(): Nav {
  const v = useContext(Ctx);
  if (!v) throw new Error('useNav must be used inside NavProvider');
  return v;
}
