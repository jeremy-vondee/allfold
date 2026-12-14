/* Allfold — navigation state.

   The prototype has five tabs, a centre add button, and pushed screens (a wallet,
   an account, a holding, a currency). That is a small enough graph to model
   directly rather than pull in a navigation library — a router would add a
   dependency and a config file for a handful of routes.

   Modelled as a **stack** rather than a single route. A single route was enough
   while every pushed screen was reached from a tab, but the editors changed
   that: an account editor is opened *from* an account screen, and closing it has
   to return to that account, not drop the user back on the tab. `route` is the
   top of the stack; `push` adds, `back` pops. */

import { createContext, useContext, useMemo, useState } from 'react';
import React from 'react';

export type Tab = 'wallets' | 'invest' | 'budgets' | 'insights' | 'more';

export type Route =
  | { name: 'wallet'; id: string }
  | { name: 'account'; id: string }
  | { name: 'holding'; id: string }
  | { name: 'currency'; id: string }
  /** An investment wallet opened as a pie: the target mix, the drift and the
      rebalance. The id is the wallet's, because a pie *is* the investment
      wallet — see AGENTS.md, "A pie is an investment wallet". */
  | { name: 'pie'; id: string }
  /** The category management page. Its id is unused, kept so every route stays
      a plain (name, id) pair. */
  | { name: 'categories'; id: string }
  /** One window's spending, every category and the payments behind it. The id
      carries the window and the currency (`CUR|from|to`), because the period is
      the Insight tab's own state and a pushed screen cannot read it. */
  | { name: 'spendDetail'; id: string }
  /** The list behind an Insight page's "All N" link. The id carries the kind, the
      currency, the window and the wallet scope (`kind|CUR|from|to|scope`),
      because they are the Insight tab's own state. */
  | { name: 'insightList'; id: string }
  /** One currency or one wallet inside Insight: its trend and the accounts that
      make it. The id is `kind|key|from|to`, where kind is `currency` or
      `wallet`. */
  | { name: 'insightDetail'; id: string }
  /** Import transactions from another app's CSV export. Its id is unused, kept
      so every route stays a plain (name, id) pair. */
  | { name: 'import'; id: string }
  /** Export a backup file, or restore one. Its id is unused, kept so every route
      stays a plain (name, id) pair. */
  | { name: 'backup'; id: string }
  /** Set the passphrase that encrypts the ledger at rest. Its id is unused. */
  /** The settings pages: Settings is an index, and each of these is one of its
      rows opened. Ids are unused, kept so every route stays a plain pair. */
  | { name: 'notifications'; id: string }
  | { name: 'languages'; id: string }
  /** Create or change the app's own PIN. Its id is unused. */
  | { name: 'pin'; id: string }
  | { name: 'accountBackup'; id: string }
  /** Editors. `id` is the thing being edited, or a sentinel for "new": the
      editors read it, so the route stays a plain (name, id) pair. */
  | { name: 'editWallet'; id: string }
  | { name: 'editAccount'; id: string }
  | { name: 'editHolding'; id: string }
  /** Create a pie, or set the target weights of the one named. `new` creates;
      anything else is the wallet whose weights are being edited. */
  | { name: 'editPie'; id: string }
  /** Record a buy or a sell. `id` is `new`, optionally `new:<accountId>` or
      `new:<accountId>:<holdingId>:<side>` to open pre-filled from a holding.
      Any other id is a recorded trade opened for editing. */
  | { name: 'editTrade'; id: string }
  | { name: 'editCategory'; id: string }
  | { name: 'editTransaction'; id: string }
  /** A monthly limit against a category. `id` is the category it is set
      against, or `new` for one not yet chosen. */
  | { name: 'editBudget'; id: string }
  /** Money expected to move on a date. `id` is the payment, or `new`. */
  | { name: 'editPlanned'; id: string }
  /** One planned payment opened: what is owed, and what happens next. */
  | { name: 'plannedPayment'; id: string }
  /** Money someone owes you. `id` is the invoice, or `new`. */
  | { name: 'editInvoice'; id: string }
  /** A savings goal: an amount to reach by a date. `id` is the goal, or `new`. */
  | { name: 'editGoal'; id: string }
  /** A debt's terms — the rate, the period and the plan. `id` is the debt, or
      `new`. A debt is a goal with terms on it, so it is a goal in the store. */
  | { name: 'editDebt'; id: string }
  /** Record a payment against a debt. `id` is the debt. */
  | { name: 'debtPayment'; id: string }
  /** One debt opened: what is owed, the curve, the next interest and payment. */
  | { name: 'debt'; id: string }
  /** One goal opened: its progress, its monthly figure and its top-ups. */
  | { name: 'goal'; id: string }
  /** An invite link's destination. `id` is the link (or a code) as it arrived;
      empty means "ask for one", which is how a phone reaches it. */
  | { name: 'join'; id: string }
  /** The three pages More opens. Ids are unused, kept so every route stays
      a plain (name, id) pair. */
  | { name: 'goals'; id: string }
  /** The debt planner: every debt, in one list. It used to be a section of
      Goals; a debt is money owed, not money saved. */
  | { name: 'debts'; id: string }
  /** Every account, grouped by currency — the flat view the Wallets tab does
      not give (it lists wallets). */
  | { name: 'accounts'; id: string }
  /** Streaks and milestones. */
  | { name: 'badges'; id: string }
  /** The badge layouts, as a gallery. It shows alternatives and changes nothing. */
  | { name: 'designs'; id: string }
  /** A feedback message, composed on the device and handed to the mail app. */
  | { name: 'feedback'; id: string }
  /** What the app stores, where it lives and how to remove it. */
  | { name: 'privacy'; id: string }
  | { name: 'invoices'; id: string }
  | { name: 'settings'; id: string }
  | { name: 'budgetPauses'; id: string }
  | { name: 'goalPauses'; id: string }
  /** A move between two accounts. `id` is the transfer, or `new:<accountId>`
      for one starting in that account. */
  | { name: 'editTransfer'; id: string }
  /** The add sheet — the centre button's transaction and instrument form. It
      rides the stack like an editor rather than being Root's own flag, so
      opening the category manager from it and coming back returns to the sheet
      with its form intact, not to the tab behind it. `id` carries the mode the
      sheet is in (`''` for the transaction form, `instrument` for the picker),
      so a screen pushed *over* the sheet — the prerequisite account editor, the
      category manager — and popped back leaves the sheet on the mode the user
      left it on, rather than remounting it on the default. */
  | { name: 'add'; id: string };

interface Nav {
  tab: Tab;
  /** The top of the stack, or null when a tab is showing on its own. */
  route: Route | null;
  /** The whole stack, bottom first. Exposed so the frame can render the screen
      *under* a modal editor: the editor sits on top, but what it was opened from
      must stay visible behind it. */
  stack: Route[];
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  /** Swap the top of the stack for another route. A screen that pushes *itself*
      again — the add sheet, changing the mode it is in — uses this rather than
      `push`, which would leave the previous instance below it and make Back
      return to a stale copy of the same sheet. */
  replace: (r: Route) => void;
  back: () => void;
}

const Ctx = createContext<Nav | null>(null);

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabState] = useState<Tab>('wallets');
  const [stack, setStack] = useState<Route[]>([]);

  const value = useMemo<Nav>(
    () => ({
      tab,
      route: stack.length ? stack[stack.length - 1] : null,
      stack,
      // Switching tabs clears the stack: landing on a tab and still being
      // inside a wallet from the other tab would be disorienting.
      setTab: (t) => {
        setStack([]);
        setTabState(t);
      },
      push: (r) => setStack((s) => [...s, r]),
      replace: (r) => setStack((s) => (s.length ? [...s.slice(0, -1), r] : [r])),
      back: () => setStack((s) => s.slice(0, -1)),
    }),
    [tab, stack],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNav(): Nav {
  const v = useContext(Ctx);
  if (!v) throw new Error('useNav must be used inside NavProvider');
  return v;
}
