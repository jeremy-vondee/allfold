# Allfold — App Flow

> Derived from `app/src/state/nav.tsx`, `app/src/ui/Root.tsx` and the screen
> files. Route names and titles are copied from `Root.tsx`; if they differ here,
> the code is right.

## 1. The two levels, and no library

Navigation has exactly two levels, modelled by hand:

1. **Tabs** — five, always at the bottom. Switching tab **clears the pushed
   stack**, so you never land on a tab while still inside a wallet from another
   tab.
2. **A route stack** — pushed screens and modal editors. `route` is the top of
   the stack; `push` adds, `back` pops. It is a stack because an editor opened
   *from* an account must close back to that account.

**Editors are modal sheets on top of the screen below them.** `Root.tsx` renders
the second-from-top route as the base while an editor is on top, so what the
editor was opened from stays visible behind it.

## 2. First run

```
First launch
   │
   ▼
Onboarding  (stands in for the whole app until a first currency is chosen)
   │  pick your first currency (becomes primary) + any others (one grid)
   │  choose full or shortened large amounts
   │  optionally explore with sample data
   ▼
Wallets tab  ──▶  normal app
```

Onboarding is not a pushed screen; it replaces the app (`Root.tsx`). The add
sheet likewise covers the tab bar while open.

## 3. The five tabs

| Tab | Screen | Purpose | Title / subtitle (`Root.tsx`) |
|-----|--------|---------|-------------------------------|
| Wallets | `WalletsScreen` | Wallets and combined net worth | "Allfold" / "Each currency is its own ledger" |
| Invest | `InvestScreen` | The portfolio, by kind / holding / sector | "Invest" / "Stocks, ETFs, funds and coins" |
| Budgets | `BudgetsScreen` | Categories against a monthly limit | "Budgets" / "What you planned, what you spent" |
| Insight | `InsightsScreen` | Six pages: Summary, Assets, Spending, Cashflow, Outlook, Balance | "Insight" / "Where the money went" |
| Settings | `SettingsScreen` | Currencies, theme, security | "Settings" / "Currencies, theme, security" |

> **Standing amendment 1:** the investment wallet is listed in the **Wallets**
> tab with the others; a wallet run as a pie offers "Open as a pie" and tapping
> that opens its pie. A wallet with no target mix has no pie and shows no
> pie-related row. `Invest` shows the breakdown.

## 4. Pushed screens

Each is reached from a tab and gets a back button.

| Route | Screen | Reached from | Title / subtitle |
|-------|--------|--------------|------------------|
| `wallet` | `WalletScreen` | Wallets tab | "Wallet" / "Accounts in this wallet" |
| `account` | `AccountScreen` | A wallet, or a currency | "Account" / "Balance and activity" |
| `holding` | `HoldingScreen` | Invest tab, an account, or a pie | "Holding" / "Position and profit" |
| `pie` | `PieScreen` | An investment wallet run as a pie | "Pie" / "Target mix, drift and rebalance" |
| `currency` | `CurrencyScreen` | Wallets tab / a currency row | "Currency" / "One currency, its own books" |
| `categories` | `CategoriesScreen` | Settings | "Categories" / "Labels for transactions and budgets" |
| `import` | `ImportScreen` | Settings; the Wallets empty state | "Import" / "Bring in a CSV, QIF, OFX, Excel or JSON from another app" |
| `backup` | `BackupScreen` | Settings | "Export & backup" / "Save everything to a file, or restore one" |

A special case: the currency route opened with id `__add__` or `__primary__`
retitles the pushed screen (`Root.tsx`).

## 5. Editors (modal sheets)

Opened over the screen that spawned them; closing returns to it.

| Route | Editor | Purpose |
|-------|--------|---------|
| `editWallet` | `WalletEditor` | Name, icon, colour |
| `editAccount` | `AccountEditor` | Where the money sits |
| `editHolding` | `HoldingEditor` | A position in an instrument |
| `editPie` | `PieEditor` | Target weights (`new` creates); a wallet may have no pie |
| `editTrade` | `TradeEditor` | A buy or a sell |
| `editCategory` | `CategoryEditor` | A label |
| `editTransaction` | `TransactionEditor` | One money movement |
| `editTransfer` | `TransferEditor` | A move between two accounts |

**Editor ids carry their target** as colon-separated parts after `new:`
(`Root.tsx` → `editorTarget`): `new:<parent>:<currency>:<kind>:<symbol>:<off>`.
Empty slots are empty strings, so a caller needing only, say, the symbol fills
the earlier ones anyway. `new` alone means "create with nothing pre-filled";
any other id means "edit the record with that id".

## 6. The add button and the add sheet

A **floating add button** sits at the tab bar's right end, raised **12px clear**
of the bar (`bottom: metric.tabbar + 12`). It is not a tab-row cell and does not
sit in a notch, so it cannot cover a tab and no tab needs a gutter. Tapping it
opens **`AddSheet`**, the chooser of what to add; each choice pushes the matching
editor.

## 7. The movement graph

```
                          ┌──────────┐
        Onboarding ──────▶│ Wallets  │──▶ Wallet ──▶ Account ──▶ editors
                          │  (tab)   │──▶ Currency ──▶ Account
                          └──────────┘
                          ┌──────────┐
                          │  Invest  │──▶ Holding ──▶ editTrade / editHolding
                          │  (tab)   │──▶ Pie (a wallet run as a pie) ──▶ editPie
                          └──────────┘
   AddSheet ◀── add ── (floating button, on any tab)
                          ┌──────────┐
                          │ Budgets  │──▶ editBudget / editPlanned / editInvoice
                          └──────────┘
                          ┌──────────┐
                          │ Insight  │
                          └──────────┘
                          ┌──────────┐
                          │ Settings │──▶ Categories ──▶ editCategory
                          │          │──▶ Import
                          │          │──▶ Export & backup
                          └──────────┘
```

*Editors are reached from more places than the common edges above show. Every
editor closes back to the screen it was opened from.*

## 8. Decided, not built

Flow changes that are agreed but not yet in the app (see `FIX-QUEUE.md`):

- A small **settings icon** where categories are used taps straight through to
  `CategoriesScreen` to edit — categories are not only reachable from Settings.
- Long **chip rows become dropdowns**; only short fixed choices stay as chips.

Built since this list was drawn: **bottom sheets drag down to dismiss**, and
**motion where it suits** — a tab or screen change fades and lifts, a sheet
rises, and a figure that changes shape (a budget bar) eases to its new size.
Reduced motion drops all of it (`ui/a11y.ts`, `ui/motion.tsx`).
