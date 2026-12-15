# Allfold

A multi-currency wallet and investment tracker for anyone with money spread
across several currencies and accounts.

Wallets group accounts and show a converted total; tap one to see the accounts
inside it. Investments is a wallet like any other — it sits in the Wallets list
with the rest — and it holds stocks, ETFs, funds, money markets and coins, in
whatever currencies they trade in. Its **pie** is the stock mix: a target weight
per company, the drift from it, and what to buy or sell to get back on target.
A pie is optional — a wallet can hold investments with no pie at all. Prices
track continuously.

Built as an installable web app (PWA) first — it runs in a browser on iPhone and
Android, and can be added to the home screen — then packaged for the App Store
and Play Store from the same codebase.

You pick your first currency at onboarding and that becomes your primary. There
is no built-in default. Amounts are held as integer minor units (pence, cents)
so totals never drift, and every currency is its own ledger: amounts are
converted for display but never silently mixed.

## What it does

- **Onboarding** — pick your first currency (it becomes your primary) and any
  others you keep, in one grid. Choice of full or shortened large amounts
  (`24,479,442.31` vs `24.5m`).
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
  decimal rules (the yen has none, the dinar has three). Market exchange rates,
  refreshed every few minutes, convert between them, and the app always says how
  old a rate is.
- **Budgets and planned payments** — track a category against a monthly limit,
  with a bar that turns amber near the limit and red past it, and list the
  payments you expect. Both can be added, changed and deleted from the Budgets
  tab.
- **Invoices** — record what someone owes you (a person, an amount, a due date, in
  its own currency) and mark it paid when the money arrives. Shown beside your
  planned payments, with a running "owed" total per currency and anything overdue
  flagged. Any invoice can be saved as a PDF to send to the person who owes you,
  or as a CSV to open in a spreadsheet. A fuller invoice can carry the client's
  contact details, a tax reference, payment terms and more, behind a "More details"
  section you open only when you need it.
- **Insight** — spending by category, a monthly trend chart, per-currency totals,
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
  never executed for you. A pie is optional — a wallet can hold investments with
  none, and then nothing pie-related is shown.
- **Price tracking** — always on. Prices track continuously; the app sends your
  symbols to the data provider and nothing else.
- **Themes** — follows your system preference by default, with light and dark one
  tap away in Settings.
- **Notifications** — a notice when a budget turns amber or red, and a reminder
  before a planned payment falls due, with a lead time you set.
- **Privacy** — tap the eye in the top bar, or flip the phone face down on the
  native build, to blur every figure at once.

All of it persists across launches. A corrupt or hand-edited save falls back to
the sample data rather than refusing to open.

## Limits, and what is not built yet

Worth stating plainly — the limits of what is there, and what is still missing:

- **Notifications.** Allfold can raise a notice when a budget turns **amber**
  (near its limit) or **red** (past it), and before a **planned payment** falls
  due — with a lead time you set (at the time, 30 minutes, an hour, a day, three
  days or a week before). On the web build they appear through your browser, so
  they need your permission; there is no server to wake the app in the
  background, so a notice is raised the next time you open it. Each notice is
  shown once per change of state, so a budget already amber is not repeated on
  every open.
- **Export and backup to a file.** Settings' "Export & backup" writes everything
  — every wallet, account, transaction, holding and budget — to a single JSON
  file you keep, and reads one back to replace what is on this device. Import
  reads every format it promises — CSV, QIF, OFX, Excel (.xlsx) and JSON — and
  takes multiple files at once. It **works out each file's currency from the file
  itself** (an OFX `<CURDEF>`, a currency code or symbol in the file) instead of
  asking, and **creates the account for you** when you have none in that currency,
  so a foreign-currency file is never a dead end and its amounts stay in their own
  currency. Both screens offer a **sample file to download**: one small valid file
  in each format on the import screen, and a sample backup on the backup screen, so
  you can see the shape (or try Restore) before touching your own data. The import
  samples also appear on the Wallets home screen while the ledger is still empty,
  so a first-time user can download one and open Import without going through
  Settings. A backup is **plain JSON unless you give it a passphrase**: a plain
  file is exactly as private as the device it is saved to, while one saved with a
  passphrase is encrypted (Argon2id + AES-GCM) and can be emailed or kept in cloud
  storage. There is no recovery if the passphrase is lost — not even the app can
  open it. See "No backup to cloud storage yet" and phase 11.
- **No accounts or sync.** No sign-in, and no sync. Data lives in this browser or
  on this device only. You can set a passphrase in Settings, which encrypts the
  ledger at rest and adds a lock screen; with no passphrase the data is stored in
  the clear, and Settings says so.
- **Shared goals are designed, not built.** Two people saving towards one goal —
  one target, one bar, both able to put money in — will work by the first person
  sending the second a link. **Anyone with the link can join.** The link carries
  the key to the goal in the part of a web address that a browser never sends to
  a server, so the relay that carries the goal between the two people cannot read
  it. A link works for a set time — the first person picks minutes, hours or
  days when they make it — and then expires; they make a new one when they need
  it, and can cancel a live link early. They are told when someone joins. It
  needs sign-in (below), so it is designed alongside sync and ships with it. The
  full design is in
  `docs/superpowers/specs/2026-11-14-shared-goals-design.md`.
- **No backup to cloud storage yet** — Google Drive and Dropbox are planned.
- **Installable PWA.** A web app you open in a browser, installable to a home
  screen: a manifest, home-screen icons and a service worker make it open offline
  from the last good bundle. There is no native App Store / Play Store build yet.
- **Rates keep themselves current.** The app refreshes the rate feed on open, on
  returning to it, and on a timer while it is open, and always shows how old the
  rate is. In the browser a closed app is refreshed too, by a periodic background
  sync in the service worker (Chrome and other Chromium browsers — Safari and
  Firefox do not implement it). On a phone the refresh happens when you open the
  app or return to it: the native background task is not shipped, because
  registering it stopped the app opening.
- **Insight takes any window you like.** Named periods, or a custom one — type a
  number and pick days, weeks, months or years — and compare against the previous
  period, the same window a year earlier, or a past date of your choosing.
- **Prices are delayed, not live.** The free tier is delayed and rate-limited, so
  a quote carries when it was last moved and the app says so. Nothing here is a
  live trading feed.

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

`npm run preview` runs a watchdog that restarts the server if it stops, so the
link stays up. For a script or a container, launch it detached and confirm it
answers:

```bash
cd app
setsid npm run preview >/tmp/preview.log 2>&1 &
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:12000/   # expect 200
```

The watchdog heals a crashed or killed server; it does not survive a machine or
workspace restart, so relaunch it after one.

To check your changes are sound:

```bash
cd app
npm test             # 755 tests, no network needed
npm run typecheck    # TypeScript, no output means clean
```

## How changes land

Every change is stated before it is made: one or two sentences naming the files
it touches, what will be different on screen, and how it will be checked. That
comes before the first edit, not after the work — and if the plan changes halfway,
that is said out loud too.

Two habits follow from it, and both exist because the opposite happened:

- **A number is measured on the running build.** `npm run preview` serves the app
  on port 12000; a size, a colour or a position in a commit message, a code
  comment or a reply comes from the browser (`boundingBox()`, `getComputedStyle`)
  in that same pass, never from a note or from memory. Told the owner a chip was
  "back at 40px" once; the build measured 36.
- **A claim about older code is read out of git.** `git show <rev>:path` answers
  what a line used to say; reconstructing it from memory invents a cause that
  never existed.

Where a rule matters, a test holds it — the chip size, the rail colours, the one
shared window row, the screen-top gap and the sheet's keyboard lift are all pinned
by the suite, so a change that forgets one fails locally and in CI instead of
reaching the phone.

## Repository layout

| Path | What it is |
|------|------------|
| `app/` | The application. Expo + TypeScript + React Native, running as a web app today and as a native app later from the same source. |
| `app/src/screens/` | One file per screen. |
| `app/src/logic/` | The parts worth testing: money, conversion, rates, quotes, mutations, persistence. No UI. |
| `app/src/ui/` | The shell — status bar, app bar, tab bar — plus shared components, charts and theming. |
| `app/tests/` | 755 tests across 30 files, run with `node --test`. No network access needed. |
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
| 0 | Clickable design prototype — all screens (built, then removed once the app superseded it) | done |
| 1 | App shell: Expo + TypeScript, navigation, theming | done |
| 2 | Storage: integer minor units, validation, seed, persistence | done |
| 3 | Wallets, accounts, transactions, categories — real data entry | done |
| 4 | Multi-currency: rates, conversion, per-currency ledgers | done |
| 5 | Budgets and planned payments | done |
| 5a | Invoices — who owes you, mark paid, beside planned payments | done |
| 6 | Insight and charts | done |
| 7 | Investments: holdings, instrument search, allocation pie | done |
| 8 | Prices: delayed quotes behind one seam | done |
| 9 | Sync: auth, zero-knowledge E2EE, push/pull (user may opt out) | security core + protocol built; auth, server, client, UI not started |
| 9a | Shared goals — two people save towards one goal, joined by an invitation link | designed, not built |
| 10 | Import from other apps (CSV → QIF → OFX → XLSX → JSON), multiple files at once | done |
| 10a | Export and backup to a file, plain or passphrase-encrypted | done |
| 11 | Security: Argon2id + AES-GCM, encrypted backup, lock screen, wipe after failed attempts | done; biometric unlock and PIN fallback remain |
| 12 | Notifications: budget amber/red alerts and upcoming-payment reminders, with user-set lead times | done |
| 13 | Backup to the user's Google Drive / Dropbox | not started |
| 14 | App Store / Play Store packaging, native keychain | not started |
| 15 | PWA: installable, offline, home-screen icon | done |

### Why this order

The shell came before storage because it decides the module layout, and
retrofitting structure onto a running app is the expensive mistake. Storage came
before any screen because the money representation — integer minor units, one
ledger per currency — is the decision every total depends on; getting it wrong
means rewriting all of them. Phases 3–8 are the wallet-and-investment feature set
in dependency order: prices need holdings to exist, and sync needs real data to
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
| `api.exchangerate.fun` for FX | No API key, CORS-enabled, and it covers all 166 currencies the app offers — including NGN, KES and GHS, which the ECB-based feeds omit. |
| Twelve Data for prices | Free tier covers stocks, ETFs and crypto through one provider, behind a seam so it can be replaced. |

Two things are deliberate non-choices:

- **No broker linking of any kind.** Positions are entered by hand; linking a
  brokerage account is not worth the risk, and no screen asks you to.
- **No third-party scripts, ever.** In a finance app every third-party script is
  an XSS foothold. There is no analytics and no tracker.

## Security

Security is designed in from the start, but most of it is not built yet — see
Phase 11 above. What is true now:

- No server. Your financial data never leaves this browser or device except for
  the symbols sent to the price provider, and nothing else.
- No third-party scripts, no analytics, no trackers.
- Money is stored as integers, so a total cannot drift and a rounding error
  cannot be used to hide a discrepancy.
- Secrets are kept out of the repository; `.gitignore` covers the usual suspects.

What is **not** true yet, and should not be assumed: there is no sync, and no
account. A passphrase **does** encrypt the data on the device (`localStorage` in
the browser, SQLite on a device) and **does** put a lock screen in front of it —
but only once one is set, and the app does not set one for you. Without it the
store is plain, so anyone with access to the browser profile or the device reads
every figure. A passphrase also brings a lock screen, and **wiping after repeated
failed attempts** is a switch in Settings (off by default): after ten consecutive
wrong passphrases the ledger is erased and the passphrase removed, and the app
says so rather than leaving an unexplained empty screen. A correct passphrase
resets the count, so a mistyped guess now and then never accumulates towards it.
Biometric unlock and a PIN fallback are designed but not built, and Settings shows
them as unavailable rather than as controls that do nothing. Sync and
encryption-in-transit are phase 11.

## Licence

Private. All rights reserved.
