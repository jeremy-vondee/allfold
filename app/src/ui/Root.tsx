/* Allfold — root frame.

   Puts the shell around whichever screen is active, and the phone frame around
   the whole thing on a wide screen, as the prototype does: a 390x844 device
   centred on the page rather than a layout stretched to the browser window.

   Two things sit in front of the shell rather than inside it:

   - the first-run screen, which replaces the whole app until a primary currency
     has been chosen;
   - the add sheet, which covers the tab bar while it is open.

   Figures blur themselves, not the frame — see ui/components.tsx. */

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from './ThemeProvider';
import { Screen, StatusBar, TabBar } from './shell';
import { useNav } from '../state/nav';
import { useApp } from '../state/AppState';
import { WalletsScreen } from '../screens/WalletsScreen';
import { InvestScreen } from '../screens/InvestScreen';
import { BudgetsScreen } from '../screens/BudgetsScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { WalletScreen } from '../screens/WalletScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { HoldingScreen } from '../screens/HoldingScreen';
import { CurrencyScreen } from '../screens/CurrencyScreen';
import { AddSheet } from '../screens/AddSheet';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { TabBarLab } from './TabBarLab';

/** Titles for the pushed screens, keyed by route name. */
const PUSHED_TITLES: Record<string, { title: string; sub: string }> = {
  wallet: { title: 'Wallet', sub: 'Accounts in this wallet' },
  account: { title: 'Account', sub: 'Balance and activity' },
  holding: { title: 'Holding', sub: 'Position and profit' },
  currency: { title: 'Currency', sub: 'One currency, its own books' },
};

const TAB_TITLES: Record<string, { title: string; sub: string }> = {
  wallets: { title: 'Allfold', sub: 'Each currency is its own ledger' },
  invest: { title: 'Invest', sub: 'Stocks, ETFs, funds and coins' },
  budgets: { title: 'Budgets', sub: 'What you planned, what you spent' },
  reports: { title: 'Reports', sub: 'Where the money went' },
  settings: { title: 'Settings', sub: 'Currencies, theme, security' },
};

export function Root() {
  const { palette: p } = useTheme();
  const { tab, route } = useNav();
  const { onboarded } = useApp();
  const [adding, setAdding] = React.useState(false);

  const pushed = route ? renderPushed(route) : null;

  // A temporary comparison page, reachable at ?lab=tabbar and nowhere else, so
  // the two tab-bar methods can be judged in the running app. Delete with
  // ui/TabBarLab.tsx once a method is chosen.
  if (Platform.OS === 'web' && window.location.search.includes('lab=tabbar')) {
    return (
      <View style={[s.page, { backgroundColor: p.bg }]}>
        <View style={[s.phone, { backgroundColor: p.surface, borderColor: p.border }]}>
          <StatusBar />
          <TabBarLab />
        </View>
      </View>
    );
  }

  // A pushed screen is titled after what it shows; a tab after the tab.
  const meta = route
    ? route.name === 'currency' && route.id === '__add__'
      ? { title: 'Add currency', sub: 'Pick a currency to keep a ledger in' }
      : route.name === 'currency' && route.id === '__primary__'
        ? { title: 'Primary currency', sub: 'The one you think in' }
        : PUSHED_TITLES[route.name]
    : TAB_TITLES[tab];

  // First run replaces the app rather than sitting on top of it: there is no
  // primary currency yet, so there is nothing coherent to show underneath.
  if (!onboarded) {
    return (
      <View style={[s.page, { backgroundColor: p.bg }]}>
        <View style={[s.phone, { backgroundColor: p.surface, borderColor: p.border }]}>
          <StatusBar />
          <OnboardingScreen />
        </View>
      </View>
    );
  }

  return (
    <View style={[s.page, { backgroundColor: p.bg }]}>
      <View style={[s.phone, { backgroundColor: p.surface, borderColor: p.border }]}>
        <StatusBar />
        {/* Screen renders the app bar outside the hide-figures blur, so the eye
            stays tappable. See ui/shell.tsx. */}
        <Screen title={meta.title} sub={meta.sub} back={!!pushed}>
          {pushed ?? (
            <>
              {tab === 'wallets' ? <WalletsScreen /> : null}
              {tab === 'invest' ? <InvestScreen /> : null}
              {tab === 'budgets' ? <BudgetsScreen /> : null}
              {tab === 'reports' ? <ReportsScreen /> : null}
              {tab === 'settings' ? <SettingsScreen /> : null}
            </>
          )}
        </Screen>
        <TabBar onAdd={() => setAdding(true)} />
        {adding ? <AddSheet onClose={() => setAdding(false)} /> : null}
      </View>
    </View>
  );
}

/** The pushed screens. Each gets a back button, because it was pushed. */
function renderPushed(route: NonNullable<ReturnType<typeof useNav>['route']>) {
  switch (route.name) {
    case 'wallet':
      return <WalletScreen id={route.id} />;
    case 'account':
      return <AccountScreen id={route.id} />;
    case 'holding':
      return <HoldingScreen id={route.id} />;
    case 'currency':
      return <CurrencyScreen id={route.id} />;
  }
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: 390,
    maxHeight: Platform.OS === 'web' ? 844 : undefined,
    overflow: 'hidden',
    borderWidth: Platform.OS === 'web' ? 1 : 0,
    borderRadius: Platform.OS === 'web' ? 44 : 0,
  },
  fill: { flex: 1 },
});
