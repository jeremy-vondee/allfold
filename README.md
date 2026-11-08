# Allfold

A multi-currency wallet and investment tracker, aiming for feature parity with
Wallet by BudgetBakers.

Wallets group accounts and show a converted total; tap one to see the accounts
inside it. Investments is a wallet like any other — it sits in the Wallets list
with the rest — and it holds stocks, ETFs, funds, money markets and coins, in
whatever currencies they trade in. Its **pie** is the stock mix: a target weight
per company, the drift from it, and what to buy or sell to get back on target.
Price tracking you switch on when you want it.

Built as a web app first — it runs in a browser on iPhone and Android with no
app store involved — then packaged for the App Store and Play Store from the
same codebase.

Everything is in **GBP** by default. Amounts are held as integer minor units
(pence, cents) so totals never drift, and every currency is its own ledger:
amounts are converted for display but never silently mixed.

## What works today

- **Onboarding** — pick a primary currency and any others you keep, in one grid.
  Choice of full or shortened large amounts (`24,479,442.31` vs `24.5m`).
- **Wallets** — add, edit and delete wallets and the accounts inside them.
  Each wallet shows its total; a combined view shows an estimated net worth with
  the portfolio added on top.
- **Accounts** — balances in their own currency, with an account screen listing
  that account's transactions.
- **Transactions** — add, edit and delete income and expense entries, with
  categories and subcategories you can manage yourself.
- **Transfers** — move money between two accounts, including across currencies.
  The form shows the rate and the converted amount, and lets you overwrite the
  arriving figure with what your bank actually delivered.
- **Multiple currencies** — 166 of them, each with correct names, symbols and
  decimal rules (the yen has none, the dinar has three). A daily reference rate
  feed converts between them, and the app always says how old a rate is.
- **Budgets** — track a category against a monthly limit, with a bar that turns
  amber near the limit and red past it.
- **Reports** — spending by category, a monthly trend chart, per-currency totals,
  period comparison, and a cash-flow forecast built from planned payments.
- **Investments** — holdings across stocks, ETFs, funds, money markets and
  crypto (bond instruments are filed under money market), each in its own
  currency. The investment wallet is listed with your other wallets; tap it to
  see what it is made of. Search the market to pick an instrument, or type one
  in by hand when the catalogue has no match. The Invest tab breaks the whole
  portfolio down by kind, holding or sector, and each position shows its gain or
  loss.
- **Pies** — give an investment wallet a target mix of its **stocks** and the app
  shows how far it has drifted and what to buy or sell to get back on target. An
  ETF, a fund or a coin in the same wallet is an investment but not a slice: a pie
  is a stock mix, so a target weight on it would say something you did not mean.
  Start from a ready-made template or set the weights yourself; suggestions are
  never executed for you.
- **Price tracking** — optional and off until you turn it on. Bring a free
  Twelve Data key; the app sends your symbols to that provider and nothing else.
- **Themes** — dark by default, with light and follow-your-device one tap away.
- **Privacy** — tap the eye in the top bar, or flip the phone face down on the
  native build, to blur every figure at once.

All of it persists across launches. A corrupt or hand-edited save falls back to
the sample data rather than refusing to open.

## What is not built yet

Worth stating plainly, because the screens exist but the wiring does not:

- **No budgets or planned-payment editor.** Budgets and planned payments are
  displayed from the sample data, but there is no way to add or change one from
  the UI yet. The underlying logic is written and tested; only the screens are
  missing.
- **No import or export.** Nothing reads from Wallet by BudgetBakers, CSV, QIF,
  OFX, XLSX or JSON, and nothing writes a backup out.
- **No accounts or sync.** No sign-in, no encryption, no lock screen. Data lives
  in this browser or on this device only. The auto-lock control on Settings
  stores your choice but nothing is wired to it.
- **Not installable yet.** The app is a web app you open in a browser; it is not
  yet a PWA you can add to a home screen, and there is no native build.
- **Price tracking is delayed, not live.** Twelve Data's free tier is delayed and
  rate-limited, so a quote carries when it was last moved and the app says so.
  Nothing here is a live trading feed.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer (Expo 58 requires it).
The app lives in `app/`.

```bash
cd app
npm install
npm run web          # dev server, then open the URL it prints
```

To build the static web version and serve it:

```bash
cd app
npm run build:web    # writes app/dist/
npm run preview      # serves dist/ on http://localhost:12000
```

To check your changes are sound:

```bash
cd app
npm test             # 195 tests, no network needed
npm run typecheck    # TypeScript, no output means clean
```

### The design prototype

`prototype/` is the original clickable design reference from before the app was
built. It is plain HTML, CSS and JavaScript with no build step and no
dependencies, and it opens straight from the filesystem. It is kept because it
is the agreed design, not because it runs anything — the app is the real thing.

```bash
cd prototype
python3 serve.py     # then open http://localhost:12000
```

Its own test suite: `cd prototype && node test.js` (61 checks).

## Repository layout

| Path | What it is |
|------|------------|
| `app/` | The application. Expo + TypeScript + React Native, running as a web app today and as a native app later from the same source. |
| `app/src/screens/` | One file per screen. |
| `app/src/logic/` | The parts worth testing: money, conversion, rates, quotes, mutations, persistence. No UI. |
| `app/src/ui/` | The shell — status bar, app bar, tab bar — plus shared components, charts and theming. |
| `app/tests/` | 405 tests across 16 files, run with `node --test`. No network access needed. |
| `prototype/` | Phase 0 design reference. Static HTML/CSS/JS, no build step. |
| `design/logo/` | Logo source and the generated SVG marks that became the app icon. |
| `AGENTS.md` | Project memory: locked decisions, conventions, and the traps that have already bitten. Read this before changing anything structural. |

Two conventions matter when reading the code:

- **Money is never a float.** Amounts are integers in minor units, and conversion
  happens in one place (`logic/money.ts`). Screens never do arithmetic on money
  themselves.
- **`logic/` is pure and UI-free**, which is why it is the part with tests. If you
  are adding a rule, it belongs there, not in a screen.

## Roadmap

| Phase | Scope | State |
|-------|-------|-------|
| 0 | Clickable design prototype — all screens | done |
| 1 | App shell: Expo + TypeScript, navigation, theming | done |
| 2 | Storage: integer minor units, validation, seed, persistence | done |
| 3 | Wallets, accounts, transactions, categories — real data entry | done |
| 4 | Multi-currency: rates, conversion, per-currency ledgers | done |
| 5 | Budgets and planned payments | **partial** — display only, no editor |
| 6 | Reports and charts | done |
| 7 | Investments: holdings, instrument search, allocation pie | done |
| 8 | Prices: delayed quotes behind one seam | done — needs your own API key |
| 9 | Sync: auth, zero-knowledge E2EE, push/pull | not started |
| 10 | Import from other apps (CSV → QIF → OFX → XLSX → JSON) | not started |
| 11 | Security: Argon2id + AES-GCM, biometric unlock, PIN, encrypted backup | not started |
| 12 | App Store / Play Store packaging, native keychain | not started |
| 13 | PWA: installable, offline, home-screen icon | not started |

### Why this order

The shell came before storage because it decides the module layout, and
retrofitting structure onto a running app is the expensive mistake. Storage came
before any screen because the money representation — integer minor units, one
ledger per currency — is the decision every total depends on; getting it wrong
means rewriting all of them. Phases 3–8 are the BudgetBakers feature set in
dependency order: prices need holdings to exist, and sync needs real data to
sync. Security sits late on purpose: it is designed behind seams now (storage
and market data are each one swappable function) so that adding encryption is a
swap rather than a rewrite, but there is nothing worth encrypting until the
feature set is complete.

## Stack

| Choice | Why |
|--------|-----|
| React Native + Expo + TypeScript | One codebase for web now and both app stores later, without a second rewrite. |
| React Native Web | The same components render in a browser, which is what makes the web version free. |
| Local storage, SQLite later | Offline-first by default. There is no server, so there is nothing to trust with your data. |
| `open.er-api.com` for FX | No API key, CORS-enabled, and it covers all 166 currencies the app offers — including NGN, KES and GHS, which the ECB-based feeds omit. |
| Twelve Data for prices | Free tier covers stocks, ETFs and crypto through one provider, behind a seam so it can be replaced. |

Two things are deliberate non-choices:

- **No Trading 212 account linking.** Your T212 positions are entered by hand.
  Linking a brokerage account is not worth the risk, and no screen asks you to.
- **No third-party scripts, ever.** In a finance app every third-party script is
  an XSS foothold. There is no analytics and no tracker.

## Security

Security is designed in from the start, but most of it is not built yet — see
Phase 11 above. What is true today:

- No server. Your financial data never leaves this browser or device except when
  you switch price tracking on, and then only your symbols go to Twelve Data.
- No third-party scripts, no analytics, no trackers.
- Money is stored as integers, so a total cannot drift and a rounding error
  cannot be used to hide a discrepancy.
- Secrets are kept out of the repository; `.gitignore` covers the usual suspects.

What is **not** true yet, and should not be assumed: there is no encryption at
rest, no passphrase, no lock, and no backup. Anyone with access to the browser
profile can read the data.

## Licence

Private. All rights reserved.
