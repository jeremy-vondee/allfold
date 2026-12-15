/* Allfold — root frame.

   Puts the shell around whichever screen is active, and the phone frame around
   the whole thing on a wide screen, as the prototype does: a 390x844 device
   centred on the page rather than a layout stretched to the browser window.

   Two things sit in front of the shell rather than inside it:

   - the first-run screen, which replaces the whole app until a primary currency
     has been chosen;
   - the add sheet, which covers the tab bar while it is open.

   Figures blur themselves, not the frame — see ui/components.tsx. */

import React, { memo, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, StyleSheet, View } from 'react-native';

import { useTheme } from './ThemeProvider';
import { useT } from './useT';
import { type Key } from '../logic/i18n';
import { Screen, TabBar } from './shell';
import { ScreenFade } from './motion';
import { SaveErrorBanner, Toast } from './components';
import { FlipSheet } from './FlipSheet';
import { useNoticeTaps } from './noticeTaps';
import { useNav, type Tab } from '../state/nav';
import { useSecureStore, useSecurity } from '../state/Security';
import { autoUpdateOnLaunch } from './updates';
import { useApp } from '../state/AppState';
import type { AccountType, CurrencyCode, HoldingType } from '../types';
import { WalletsScreen } from '../screens/WalletsScreen';
import { InvestScreen } from '../screens/InvestScreen';
import { BudgetsScreen } from '../screens/BudgetsScreen';
import { InsightsScreen } from '../screens/InsightsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { GoalsScreen } from '../screens/GoalsScreen';
import { DebtsScreen } from '../screens/DebtsScreen';
import { AccountsScreen } from '../screens/AccountsScreen';
import { BadgesScreen } from '../screens/BadgesScreen';
import { FeedbackScreen } from '../screens/FeedbackScreen';
import { PrivacyScreen } from '../screens/PrivacyScreen';
import { InvoicesScreen } from '../screens/InvoicesScreen';
import { WalletScreen } from '../screens/WalletScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { HoldingScreen } from '../screens/HoldingScreen';
import { PieScreen } from '../screens/PieScreen';
import { PieEditor } from '../screens/PieEditor';
import { CurrencyScreen } from '../screens/CurrencyScreen';
import { CategoriesScreen } from '../screens/CategoriesScreen';
import { SpendDetailScreen } from '../screens/SpendDetailScreen';
import { InsightListScreen } from '../screens/InsightListScreen';
import { InsightDetailScreen } from '../screens/InsightDetailScreen';
import { ImportScreen } from '../screens/ImportScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { AddSheet, modeFromRouteId } from '../screens/AddSheet';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import {
  AccountEditor, HoldingEditor, TradeEditor, TransactionEditor, TransferEditor, WalletEditor,
} from '../screens/Editors';
import { CategoryEditor } from '../screens/CategoryEditor';
import { PinScreen } from '../screens/PinScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { LanguagesScreen } from '../screens/LanguagesScreen';
import { AccountBackupScreen } from '../screens/AccountBackupScreen';
import { BudgetEditor } from '../screens/BudgetEditor';
import { PlannedEditor } from '../screens/PlannedEditor';
import { PlannedPaymentScreen } from '../screens/PlannedPaymentScreen';
import { InvoiceEditor } from '../screens/InvoiceEditor';
import { GoalEditor } from '../screens/GoalEditor';
import { GoalScreen } from '../screens/GoalScreen';
import { DebtEditor } from '../screens/DebtEditor';
import { DebtPaymentSheet } from '../screens/DebtPaymentSheet';
import { DebtScreen } from '../screens/DebtScreen';
import { JoinScreen } from '../screens/JoinScreen';
import { BudgetPausesScreen, GoalPausesScreen } from '../screens/PauseHistoryScreen';

/** Editors take a plain (name, id) route, so "new" is encoded in the id: an id
    beginning `new:` means create, and anything after the colon is the parent to
    pre-fill (the wallet a new account goes in, the account a holding goes in).
    A third colon-separated part carries a currency, for an editor opened from a
    currency ledger rather than from a parent record: `new::GBP` is "a new thing
    with no parent, in GBP". A fourth carries a type, used by the Invest empty
    state to open a new account already typed as Investment: `new:::Investment`.
    A fifth carries a symbol, used by the add sheet's instrument picker to open
    the holding editor with that instrument already chosen: `new::::AAPL`.
    A sixth carries the off-market flag, `off`, used by the add sheet's "not
    listed" door to open the holding editor straight into the hand-entry fields
    with the type already set: `new:::::off`. */
function editorTarget(id: string): { existing?: string; parent?: string; currency?: string; type?: string; symbol?: string; offMarket?: boolean } {
  if (id.startsWith('new:')) {
    // Positional: `new:<parent>:<currency>:<type>:<symbol>:<off>`. Every slot is
    // optional and empty slots are empty strings, so a caller that needs only
    // the symbol still has to fill the ones before it.
    const [, parent, currency, type, symbol, off] = id.split(':');
    return {
      parent: parent || undefined,
      currency: currency || undefined,
      type: type || undefined,
      symbol: symbol || undefined,
      offMarket: off === 'off' ? true : undefined,
    };
  }
  if (id === 'new') return {};
  return { existing: id };
}

/** The four lists one route serves, each titled by what it holds. */
const LIST_TITLES: Record<string, Key> = {
  wallets: 'title.insightWallets',
  transactions: 'title.insightTransactions',
  due: 'title.insightDue',
  currencies: 'title.insightCurrencies',
  categories: 'title.spendDetail',
};

/** Titles for the pushed screens, keyed by route name. */
const PUSHED_TITLES: Record<string, Key> = {
  wallet: 'title.wallet',
  account: 'title.account',
  plannedPayment: 'title.plannedPayment',
  holding: 'title.holding',
  pie: 'title.pie',
  currency: 'title.currency',
  goal: 'title.goal',
  debt: 'title.debt',
  join: 'title.join',
  categories: 'title.categories',
  spendDetail: 'title.spendDetail',
  insightList: 'title.insightList',
  insightDetail: 'title.insightList',
  import: 'title.import',
  backup: 'title.backup',
  goals: 'more.goals',
  debts: 'more.debt',
  accounts: 'more.accounts',
  badges: 'more.badges',
  feedback: 'more.feedback',
  privacy: 'more.privacy',
  invoices: 'more.invoices',
  settings: 'more.settings',
  theme: 'title.theme',
  shortNumbers: 'title.shortNumbers',
  notifications: 'title.notifications',
  languages: 'title.languages',
  pin: 'title.pin',
  accountBackup: 'title.accountBackup',
  editWallet: 'title.editWallet',
  editAccount: 'title.editAccount',
  editHolding: 'title.editHolding',
  editPie: 'title.editPie',
  editTrade: 'title.editTrade',
  editCategory: 'title.editCategory',
  editTransaction: 'title.editTransaction',
  editTransfer: 'title.editTransfer',
};

const TAB_TITLES: Record<string, Key> = {
  wallets: 'tab.wallets',
  invest: 'tab.invest',
  budgets: 'tab.budgets',
  insights: 'tab.insights',
  more: 'tab.more',
};

export function Root() {
  // A notice tapped in the notification bar opens the thing it names.
  useNoticeTaps();
  const { palette: p } = useTheme();
  const t = useT();
  const { tab, route, stack, push, back, setTab } = useNav();
  const app = useApp();
  const { onboarded } = app;
  const store = useSecureStore();
  // Any touch restarts the idle clock, so "lock after 1 minute" means a minute
  // of not using the app rather than a minute since it opened.
  const { bump } = useSecurity();

  /* A published update arrives on the launch *after* the one that downloaded it,
     so publishing and then opening the app twice in a row can land inside that
     gap and look as though nothing shipped. This fetches it and restarts into it
     on a single launch. A no-op off the device; it never blocks the first paint
     and it cannot loop (see `autoUpdateOnLaunch`). */
  React.useEffect(() => {
    void autoUpdateOnLaunch(store.store);
  }, [store]);

  /* A link opened in a browser lands here, not on the Wallets tab: the invite is
     the whole point of the visit.

     Two doors, because a link arrives two ways. On **load** the hash is read
     once, after mount, since the store has to be loaded before a goal can be
     made from it. **In a running app** a hash-only navigation is not a page load
     at all — the browser changes the fragment and nothing remounts — so a
     `hashchange` listener is what catches a link pasted into the address bar of
     the app already on screen. Without it that paste did nothing whatsoever,
     which is indistinguishable from a broken link.

     The hash is cleared before the route is pushed, so a reload does not reopen
     an invitation already answered; that clear fires `hashchange` too, and the
     listener finds nothing and returns. */
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const win = globalThis as {
      location?: { hash: string };
      addEventListener?: (t: string, f: () => void) => void;
      removeEventListener?: (t: string, f: () => void) => void;
    };
    const open = () => {
      const hash = win.location?.hash ?? '';
      if (!hash.startsWith('#/join/')) return;
      if (win.location) win.location.hash = '';
      push({ name: 'join', id: hash });
    };
    open();
    win.addEventListener?.('hashchange', open);
    return () => win.removeEventListener?.('hashchange', open);
  }, [push]);

  /* And again when the app comes back from the background: a phone left open for
     days would otherwise keep the bundle it started with. The same five-minute
     gap protects against a flurry of foregrounds re-fetching what it already
     has, and the restart is the only way to swap a running bundle — there is no
     way to change the JavaScript under a live app. */
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void autoUpdateOnLaunch(store.store);
    });
    return () => sub.remove();
  }, [store]);

  /* The phone's own Back button walks the app's own history, and only then
     leaves it. Without this, Back closed the app from anywhere — a wallet, an
     account, a sheet — which reads as the app crashing rather than navigating.
     The order is the platform's convention: the top of the stack first (a sheet
     is a route, so this covers it), then the first tab, and only from there does
     Back mean "leave". */
  const stackDepth = stack.length;
  React.useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stackDepth > 0) {
        back();
        return true;
      }
      if (tab !== 'wallets') {
        setTab('wallets');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stackDepth, tab, back, setTab]);

  /* Setup's answer can be a screen: "import a bank file" closes setup and opens
     the importer, so the first thing the app shows is the way in the user chose.
     The push is cleared as it is used — a reload must not reopen the importer,
     and the answer has already done its work by then. */
  const { pendingPush, clearPendingPush } = app;
  React.useEffect(() => {
    if (!onboarded || pendingPush !== 'import') return;
    clearPendingPush();
    push({ name: 'import', id: '' });
  }, [onboarded, pendingPush, clearPendingPush, push]);

  // Modals are sheets that sit over a screen rather than replacing it: the
  // editors, and the add sheet. The screen below a modal is the one under it on
  // the stack, so it stays visible behind the sheet and closing the sheet
  // returns to it rather than to the tab. The add sheet rides the stack for the
  // same reason an editor does — the category manager can be opened from inside
  // it, and coming back must land on the sheet again, not on the tab behind it.
  const modalOnTop = !!route && isModalRoute(route.name);
  const baseRoute = modalOnTop ? (stack.length > 1 ? stack[stack.length - 2] : null) : route;
  const pushed = !!baseRoute && !isModalRoute(baseRoute.name);

  /* Which screen the user is looking at — the route's *name* only, never its
     id, which can name an account or a currency. A ref carries the recorder so
     the effect depends on the screen and not on a closure rebuilt each render. */
  const trackRef = useRef(app.track);
  trackRef.current = app.track;
  const screenName = baseRoute?.name ?? tab;
  useEffect(() => {
    trackRef.current('screen_viewed', { screen: screenName });
  }, [screenName]);
  const modal = modalOnTop && route ? renderModal(route, back) : null;

  // Every screen on the stack stays mounted; only the top one is shown and the
  // ones beneath it are hidden, not unmounted. Unmounting the screen below a
  // pushed screen rebuilt its DOM on return, so Back dropped the list back to the
  // top — from a goal, an account, a wallet alike. Keeping the layer mounted
  // leaves its scroll position where the user left it. The tab is the bottom
  // layer, so returning to a tab is the same story. Modal editors are not layers:
  // they are `Modal`s drawn over the frame, so the screen below them is simply the
  // top layer here.
  const nonModal = stack.filter((r) => !isModalRoute(r.name));
  /* A tab is mounted the first time it is visited and then kept, hidden, the
     way a pushed screen is kept under the next one. Unmounting it on a tab tap
     rebuilt the whole screen on return — the Invest card's curve included, which
     meant a measured layout, a rebuilt path and a fresh mount every time the tab
     was opened, and that is what read as a re-render between tabs. */
  const [visitedTabs, setVisitedTabs] = useState<Tab[]>(() => [tab]);
  useEffect(() => {
    setVisitedTabs((seen) => (seen.includes(tab) ? seen : [...seen, tab]));
  }, [tab]);
  const layers = [
    ...visitedTabs.map((t) => ({
      key: `tab:${t}`,
      node: tabBody(t),
      visible: t === tab && nonModal.length === 0,
    })),
    ...nonModal.map((r, i) => ({
      key: `${i}:${r.name}:${r.id}`,
      node: renderPushed(r),
      visible: i === nonModal.length - 1,
    })),
  ];
  const topKey = nonModal.length > 0 ? layers[layers.length - 1].key : `tab:${tab}`;

  // A pushed screen is titled after what it shows; a tab after the tab. An
  // editor is a sheet, so it carries its own title and needs none here.
  // A plan is titled by the thing it pays, like a wallet or an account: "Rent —
  // Flat 12" says which plan this is, where "Planned payment" would fit all of
  // them. The name is data, so it is read here rather than mapped from a key.
  // A currency or a wallet inside Insight names itself: "GBP", "Stocks &
  // Shares". The name is data, so it is read here rather than mapped from a key.
  const insightTitle =
    pushed && baseRoute!.name === 'insightDetail'
      ? (() => {
          const [kind, key] = baseRoute!.id.split('|');
          if (kind === 'wallet') return app.data.wallets.find((w) => w.id === key)?.name;
          return key;
        })()
      : undefined;
  const plannedTitle =
    pushed && baseRoute!.name === 'plannedPayment'
      ? app.data.planned.find((x) => x.id === baseRoute!.id)?.payee
      : undefined;
  const titleKey = pushed
    ? baseRoute!.name === 'currency' && baseRoute!.id === '__add__'
      ? 'title.addCurrency'
      : baseRoute!.name === 'currency' && baseRoute!.id === '__primary__'
        ? 'title.primaryCurrency'
        : baseRoute!.name === 'insightList'
          ? LIST_TITLES[baseRoute!.id.split('|')[0]] ?? 'title.insightList'
          : PUSHED_TITLES[baseRoute!.name]
    : TAB_TITLES[tab];

  // First run replaces the app rather than sitting on top of it: there is no
  // primary currency yet, so there is nothing coherent to show underneath.
  if (!onboarded) {
    return (
      <View style={[s.page, { backgroundColor: p.bg }]}>
        <View style={[s.phone, { backgroundColor: p.surface, borderColor: p.border }]}>
          <OnboardingScreen />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[s.page, { backgroundColor: p.bg }]}
      onStartShouldSetResponderCapture={() => {
        bump();
        return false;
      }}
    >
      <View style={[s.phone, { backgroundColor: p.surface, borderColor: p.border }]}>
        {/* Screen renders the app bar outside the hide-figures blur, so the eye
            stays tappable. See ui/shell.tsx. */}
        <Screen title={insightTitle ?? plannedTitle ?? t(titleKey)} back={pushed}>
          {/* A failed save is raised here, under the app bar (so the eye and Back
              stay tappable) and above the screen body, so it is seen whatever
              screen the change was made from. A sheet covers this frame, so the
              add sheet draws the same banner inside itself as well. */}
          <SaveErrorBanner />
          {/* A wipe leaves the app empty; without this the data would simply be
              gone with no word of explanation. Drawn here, not on the lock
              screen, because a wipe unlocks the app and the lock screen is
              unmounted by then. */}
          {/* The body fades and lifts when the place changes — a tab switch, or a
              screen pushed or popped — so navigation reads as movement rather
              than an instant swap. Keyed on the top layer, so opening an editor
              (a sheet over the screen below it) does not replay the transition
              behind the sheet. Every layer stays mounted underneath; the fade
              plays over the change of top and never unmounts what is below. */}
          <ScreenFade trigger={topKey}>
            {layers.map(({ key, node, visible }) => (
              <View key={key} style={visible ? s.layer : s.layerHidden}>
                {node}
              </View>
            ))}
          </ScreenFade>
        </Screen>
        <TabBar
          onAdd={() => push({ name: 'add', id: '' })}
          /* Insight has no "add": the button floated over the foot's next-page
             link and covered it. The mockup draws the foot edge to edge. */
          hideAdd={baseRoute?.name === 'plannedPayment' || tab === 'insights'}
        />
        {/* A confirmation of something that has no visible result, over the bar
            and under any sheet. */}
        <Toast />
        {modal}
        {/* One reminder of the app's own, drawn over everything the tab bar
            covers: a flip explains itself once, because the figures are hidden
            and the user has no idea why. Notices are **not** repeated here —
            they are the operating system's, so a budget that has gone over
            arrives in the notification bar and is acted on there, once. */}
        {app.flipNotice ? <FlipSheet onClose={app.dismissFlipNotice} /> : null}
      </View>
    </View>
  );
}

/** The tab screens, keyed by tab id. One function so the layer stack can build
    the bottom layer from the current tab the same way it builds the pushed ones. */
/* Memoised so a tab tap re-renders the shell and the screen being opened, not
   every screen still mounted underneath. The screens read the store through
   context, which reaches them regardless of memo; what this stops is the shell's
   own state (the tab, the stack, a toast) dragging four idle screens through a
   render each time. */
const TAB_SCREENS: Record<Tab, React.ComponentType> = {
  wallets: memo(WalletsScreen),
  invest: memo(InvestScreen),
  budgets: memo(BudgetsScreen),
  insights: memo(InsightsScreen),
  more: memo(MoreScreen),
};

function tabBody(tab: Tab) {
  const Screen = TAB_SCREENS[tab];
  return <Screen />;
}

const EDITOR_ROUTES = [
  'editWallet', 'editAccount', 'editHolding', 'editPie', 'editTrade', 'editCategory', 'editTransaction', 'editTransfer',
  'editBudget', 'editPlanned', 'editInvoice', 'editGoal', 'editDebt', 'debtPayment',
] as const;

/** Routes that render as a modal sheet over the screen below them. The editors,
    plus the add sheet — see the note in `Root`. */
function isModalRoute(name: string): boolean {
  return name === 'add' || (EDITOR_ROUTES as readonly string[]).includes(name);
}

/** The modal sheets, each built from its route. `back` closes the sheet. */
function renderModal(
  route: NonNullable<ReturnType<typeof useNav>['route']>,
  back: () => void,
) {
  if (route.name === 'add') {
    return <AddSheet onClose={back} initialMode={modeFromRouteId(route.id)} routeId={route.id} />;
  }
  return renderEditor(route);
}

/** The editor sheets, each built from its route. */
function renderEditor(route: NonNullable<ReturnType<typeof useNav>['route']>) {
  const { existing, parent, currency, type, symbol, offMarket } = editorTarget(route.id);
  switch (route.name) {
    case 'editWallet':
      return <WalletEditor id={existing} type={type} currency={currency} />;
    case 'editAccount':
      return <AccountEditor id={existing} walletId={parent} currency={currency} type={type as AccountType | undefined} />;
    case 'editHolding':
      return (
        <HoldingEditor
          id={existing}
          accountId={parent}
          symbol={symbol}
          type={type as HoldingType | undefined}
          offMarket={offMarket}
        />
      );
    case 'editPie':
      // `new` creates a pie; any other id is the investment wallet whose target
      // weights are being set. Both are the same sheet, at different moments.
      return <PieEditor id={existing} />;
    case 'editTrade':
      // `new:<accountId>:<holdingId>:<side>` records a trade; any other id is a
      // recorded trade being opened for editing, where the position and account
      // are fixed and only the figures move.
      return existing ? (
        <TradeEditor tradeId={existing} />
      ) : (
        <TradeEditor accountId={parent} holdingId={currency} side={type as 'Buy' | 'Sell' | undefined} />
      );
    case 'editCategory':
      return <CategoryEditor id={existing} parentId={parent} />;
    case 'editTransaction':
      return (
        <TransactionEditor
          id={existing}
          accountId={parent}
          currency={currency as CurrencyCode | undefined}
        />
      );
    case 'editTransfer':
      return <TransferEditor id={existing} fromAccountId={parent} />;
    case 'editBudget':
      // `id` is the category the budget is set against; `new` means none chosen
      // yet, and the editor's own field decides it.
      return <BudgetEditor id={route.id === 'new' ? undefined : route.id} />;
    case 'editPlanned':
      return <PlannedEditor id={existing} />;
    case 'editInvoice':
      return <InvoiceEditor id={existing} />;
    case 'editGoal':
      return <GoalEditor id={existing} />;
    case 'editDebt':
      return <DebtEditor id={existing} />;
    case 'debtPayment':
      return <DebtPaymentSheet debtId={route.id} />;
    default:
      return null;
  }
}

/** The pushed screens. Each gets a back button, because it was pushed. */
function renderPushed(route: NonNullable<ReturnType<typeof useNav>['route']>) {
  switch (route.name) {
    case 'wallet':
      return <WalletScreen id={route.id} />;
    case 'account':
      return <AccountScreen id={route.id} />;
    case 'plannedPayment':
      return <PlannedPaymentScreen id={route.id} />;
    case 'holding':
      return <HoldingScreen id={route.id} />;
    case 'pie':
      return <PieScreen id={route.id} />;
    case 'currency':
      return <CurrencyScreen id={route.id} />;
    case 'categories':
      return <CategoriesScreen />;
    case 'spendDetail':
      return <SpendDetailScreen id={route.id} />;
    case 'insightList':
      return <InsightListScreen id={route.id} />;
    case 'insightDetail':
      return <InsightDetailScreen id={route.id} />;
    case 'import':
      return <ImportScreen />;
    case 'backup':
      return <BackupScreen />;
    case 'pin':
      return <PinScreen />;
    case 'notifications':
      return <NotificationsScreen />;
    case 'languages':
      return <LanguagesScreen />;
    case 'accountBackup':
      return <AccountBackupScreen />;
    case 'goal':
      return <GoalScreen id={route.id} />;
    case 'debt':
      return <DebtScreen id={route.id} />;
    case 'join':
      return <JoinScreen id={route.id} />;
    case 'goals':
      return <GoalsScreen />;
    case 'debts':
      return <DebtsScreen />;
    case 'accounts':
      return <AccountsScreen />;
    case 'badges':
      return <BadgesScreen />;
    case 'feedback':
      return <FeedbackScreen />;
    case 'privacy':
      return <PrivacyScreen />;
    case 'invoices':
      return <InvoicesScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'budgetPauses':
      return <BudgetPausesScreen id={route.id} />;
    case 'goalPauses':
      return <GoalPausesScreen id={route.id} />;
  }
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  /* On web the app is shown at phone width so the mobile layout is what you
     see. The frame is deliberately square: a rounded, bordered wrapper reads
     as a card, and every card inside it then reads as a card in a card. The
     rounding is decoration on the preview, not part of the app. */
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: 390,
    maxHeight: Platform.OS === 'web' ? 844 : undefined,
    overflow: 'hidden',
  },
  /* One layer per screen on the stack. The top one fills the body; the ones
     beneath it are `display: none` rather than unmounted, so their DOM — and the
     scroll position inside it — survives until the user comes back. */
  layer: { flex: 1 },
  layerHidden: { display: 'none' },
});
