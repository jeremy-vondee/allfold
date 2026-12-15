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

It runs as an installable web app (PWA) in a browser on iPhone and Android, and
as an Android app from the same codebase. The App Store and Play Store builds
come from it too.

You pick your first currency at onboarding and that becomes your primary. There
is no built-in default. Amounts are held as integer minor units (pence, cents)
so totals never drift, and every currency is its own ledger: amounts are
converted for display but never silently mixed.

## What it does

- **Onboarding** — pick your first currency (it becomes your primary) and any
  others you keep, in one grid. Then say where your money is: import a bank file,
  add a wallet by hand, look around the sample, or skip. Choice of full or
  shortened large amounts (`24,479,442.31` vs `24.5m`).
- **Wallets** — add, edit and delete wallets and the accounts inside them. Each
  wallet shows its total; a combined view shows an estimated net worth with the
  portfolio added on top.
- **Accounts** — balances in their own currency, with an account screen listing
  that account's transactions and holdings.
- **Transactions** — add, edit and delete income and expense entries, with
  categories and subcategories you can manage yourself, to any depth.
- **Transfers** — move money between two accounts, including across currencies.
  The form shows the rate and the converted amount, and lets you overwrite the
  arriving figure with what your bank actually delivered.
- **Multiple currencies** — 166 of them, each with correct names, symbols and
  decimal rules (the yen has none, the dinar has three). Reference exchange rates
  convert between them, and the app always says how old a rate is.
- **Budgets** — a category against a monthly limit, with a bar that turns amber
  near the limit and red past it. A budget can be paused, which keeps its limit,
  its spend and its history but stops tracking it and stops its alerts; every
  pause is recorded with its dates.
- **Planned payments** — the payments you expect, listed by due date, feeding the
  forecast on Insight.
- **Goals** — save towards a target by a date, with contributions, a monthly figure and
  a progress bar. A goal can be paused the same way a budget can, and it carries
  its own pause history.
- **Debts** — money you owe, with the schedule, the interest and what is left.
- **Invoices** — record what someone owes you (a person, an amount, a due date, in
  its own currency) and mark it paid when the money arrives. Shown beside your
  planned payments, with a running "owed" total per currency and anything overdue
  flagged. Any invoice can be saved as a PDF to send, or as a CSV to open in a
  spreadsheet. A fuller invoice can carry the client's contact details, a tax
  reference, payment terms and more, behind a "More details" section you open
  only when you need it.
- **Insight** — spending by category, a monthly trend chart in five styles, a
  per-currency breakdown, a period comparison and a cash-flow forecast built from
  planned payments. The window is yours: the named periods, or a custom number of
  days, weeks, months or years, compared with the previous period, the same window
  a year earlier, or a past date you enter.
- **Investments** — holdings across stocks, ETFs, funds, money markets and crypto
  (bond instruments are filed under money market), each in its own currency. The
  investment wallet is listed with your other wallets; tap it to see what it is
  made of. Search the market to pick an instrument, or type one in by hand when
  the catalogue has no match. The Invest tab breaks the whole portfolio down by
  kind, holding or sector, plots its performance over seven windows, and shows
  each position's gain or loss.
- **Pies** — give an investment wallet a target mix of its **stocks** and the app
  shows how far it has drifted and what to buy or sell to get back on target. An
  ETF, a fund or a coin in the same wallet is an investment but not a slice: a pie
  is a stock mix, so a target weight on it would say something you did not mean.
  Start from a ready-made template or set the weights yourself; suggestions are
  never executed for you.
- **Fixed terms** — a fixed deposit or treasury bill, with its rate, its dates and
  the interest it has earned. At maturity it is cashed out or rolled over, and
  only the interest is booked as income.
- **Income** — a fund or money-market line can post its interest automatically,
  with a rate that can change without rewriting the interest already posted.
- **Badges and streaks** — counted from what the ledger holds: what was put away,
  kept or paid down. Nothing is awarded for spending.
- **Price tracking** — always on. Prices track continuously through the app's own
  proxy; the app sends your symbols to the data provider and nothing else.
- **Notifications** — one switch. The app tells you when a budget turns amber,
  again when it turns red, and before a planned payment, a term's maturity or a
  dividend's ex-date. On a phone a dated reminder is scheduled with the system, so
  it arrives with Allfold closed.
- **Themes** — follows your system preference by default, with light and dark one
  tap away in Settings.
- **Languages** — English, French, Spanish, German, Italian, Portuguese, Dutch
  and Japanese.
- **Privacy** — tap the eye in the top bar, or flip the phone face down on the
  native build, to blur every figure at once.
- **Lock** — on a device the ledger is sealed at rest with a key held in the
  system keystore, and auto-lock is one setting away. Unlocking asks the phone for
  its own credential: a fingerprint, a face, or the device PIN. An Allfold PIN is
  optional and sits beside biometrics.
- **Import** — CSV, QIF, OFX, Excel (.xlsx) and JSON, several files at once, with
  the currency read from the file itself and the account created when you have
  none in it. A sample file of each format is one tap away.
- **Export and backup** — the whole dataset to a file, plain or passphrase-
  encrypted, and back again. Signed in with Google, a backup goes to the app's
  own hidden folder in your Drive, on a schedule you pick or on demand.

All of it persists across launches. A corrupt or hand-edited save falls back to
the sample data rather than refusing to open.

## Limits, and what is not built yet

Worth stating plainly — the limits of what is there, and what is still missing:

- **There is no server, so sync is not on.** A zero-knowledge sync engine exists
  (`logic/sync.ts`, `syncRun.ts`, `syncClient.ts`) and is wired into the store,
  but it needs a relay to point at and none is deployed, so the app runs
  local-only. Nothing is uploaded anywhere unless you ask for a backup.
- **Sign-in is built and blocked on one deployment.** Settings › Account signs in
  with Google and backs up to your own Drive app folder (`drive.appdata`, a
  non-sensitive scope). The token exchange runs in the same Cloudflare Worker that
  serves prices, and that route is not deployed yet, so the row reports that
  sign-in is not configured on this build.
- **Dropbox is not built.** Google Drive is.
- **A shared goal is joined by a link, and the link is all there is.** A goal can
  be sent to one other person as an invitation that carries its description in the
  link itself, so it opens on a phone with no signal. Their contributions stay on
  their phone until sync is on, so the app says what it knows and no more.
- **Rates are hourly reference rates, not tick-by-tick.** The free feed publishes
  about once an hour. The app refreshes on open, on returning to it and on a timer
  while it is open, and always shows how old the rate is. In the browser a closed
  app is refreshed by a periodic background sync in the service worker (Chrome and
  other Chromium browsers — Safari and Firefox do not implement it); on a phone
  the refresh happens when you open the app or return to it.
- **Prices are the exchange's last trade, not a live trading feed.** They are
  polled through the app's own proxy and the app says how fresh a quote is.
  Nothing here places an order or links to a broker.
- **The web build has no keystore**, so the ledger is stored in the clear there
  and Settings says so. The device build is the one that is sealed at rest.
- **Notifications need your permission**, and the web build can only raise one
  while the app is open: a browser has no scheduler. On a phone, a dated reminder
  is handed to the system and arrives with the app closed.
- **Android is built; iOS is not.** The Android app ships as an APK from EAS
  (currently 0.3.0) and takes JavaScript-only fixes over the air; the App Store
  and Play Store builds, and the iOS keychain, are still ahead.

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
npm run preview      # serves dist/ on http://localhost:12000, rebuilding on change
```

`npm run preview` rebuilds `dist/` whenever a source file changes, fast-forwards
`main` from the remote when that is safe, and runs a watchdog that restarts the
server if it stops, so the link stays up. For a script or a container, launch it
detached and confirm it answers:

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
npm test             # 1753 tests, no network needed
npm run typecheck    # TypeScript, no output means clean
```

To ship a JavaScript-only change to an installed Android build, `npm run update`
publishes it to the `preview` channel; the app picks it up on its next launch.
A change that touches native code, a permission or an icon needs a new build.

## How changes land

Every change is stated before it is made: one or two sentences naming the files
it touches, what will be different on screen, and how it will be checked. That
comes before the first edit, not after the work — and if the plan changes halfway,
that is said out loud too.

Two habits follow from it, and both exist because the opposite happened:

- **A number is measured on the running build.** `npm run preview` serves the app
  on port 12000; a size, a colour or a position in a commit message, a code
  comment or a reply comes from the browser (`boundingBox()`, `getComputedStyle`)
  in that same pass, never from a note or from memory.
- **A claim about older code is read out of git.** `git show <rev>:path` answers
  what a line used to say; reconstructing it from memory invents a cause that
  never existed.

Where a rule matters, a test holds it — the axis geometry, the chip size, the rail
colours, the one shared window row, the screen-top gap, the sheet's keyboard lift
and the allow-list every analytics event passes through are all pinned by the
suite, so a change that forgets one fails locally and in CI instead of reaching
the phone.

## Repository layout

| Path | What it is |
|------|------------|
| `app/` | The application. Expo + TypeScript + React Native, running as a web app and an Android app from the same source. |
| `app/src/screens/` | One file per screen. |
| `app/src/logic/` | The parts worth testing: money, conversion, rates, quotes, mutations, persistence, a chart's geometry, sync. No UI. |
| `app/src/ui/` | The shell — status bar, app bar, tab bar — plus shared components, charts, theming and the platform seams (storage, rates, analytics, notifications). |
| `app/src/state/` | The one store (`AppState`), navigation, security and theme. |
| `app/src/data/` | The seed, the 166-currency table (generated), icons, categories, wallet and pie templates. |
| `app/tests/` | 1753 tests across 97 files, run with `node --test`. No network access needed. |
| `app/workers/yahoo-quotes/` | The Cloudflare Worker that serves prices, history and logos to a browser Yahoo will not answer. |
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
| 5 | Budgets, planned payments, and pausing both | done |
| 5a | Invoices — who owes you, mark paid, PDF and CSV | done |
| 6 | Insight and charts | done |
| 7 | Investments: holdings, instrument search, allocation pie | done |
| 8 | Prices: the Yahoo proxy, with Twelve Data as the fallback | done |
| 9 | Sync: zero-knowledge E2EE, push/pull, user may opt out | engine built; needs a deployed relay |
| 9a | Shared goals — invitation links that work offline | done; contributions need sync |
| 10 | Import from other apps (CSV → QIF → OFX → XLSX → JSON), multiple files at once | done |
| 10a | Export and backup to a file, plain or passphrase-encrypted | done |
| 11 | Security: keystore-sealed ledger, lock screen, biometrics, PIN, auto-lock | done |
| 12 | Notifications: budgets, payments, maturities, dividends — scheduled with the system | done |
| 13 | Backup to the user's Google Drive | built; needs the worker's token route deployed |
| 14 | Android packaging and over-the-air updates | done (0.3.0); App Store and Play Store builds ahead |
| 15 | PWA: installable, offline, home-screen icon | done |
| 16 | Analytics and crash reporting, consent-first | done |
| 17 | Goals, debts, badges | done |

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
| React Native + Expo + TypeScript | One codebase for web, Android and iOS, without a second rewrite. |
| React Native Web | The same components render in a browser, which is what makes the web version free. |
| SQLite on a device, `localStorage` on the web | Offline-first by default, behind one store interface. There is no server, so there is nothing to trust with your data. |
| `api.exchangerate.fun` for FX | No API key, CORS-enabled, hourly, and it covers all 166 currencies the app offers — including NGN, KES and GHS, which the ECB-based feeds omit. |
| Yahoo Finance through the app's own Cloudflare Worker | The exchange's own last trade for NASDAQ, the LSE and XETR; the worker supplies the CORS header Yahoo will not, and caches the answer. |
| Twelve Data | The fallback for a symbol Yahoo cannot price, behind one seam. |
| `expo-local-authentication`, `expo-secure-store` | The lock is the platform's own prompt, and the key is the platform's own keystore. |
| PostHog (EU) | Product analytics and crash reports, consent-first and allow-listed. |

Three things are deliberate non-choices:

- **No broker linking of any kind.** Positions are entered by hand; linking a
  brokerage account is not worth the risk, and no screen asks you to.
- **No third-party script is loaded at run time.** In a finance app every
  third-party script is an XSS foothold. The reporting library ships inside the
  app, talks only to PostHog's EU endpoint, and sends only the events on its
  allow-list — never an amount, a name or a note.
- **No session replay.** It would record the screen a finance app is showing.

## Security

- **On a device the ledger is sealed at rest.** A 32-byte key is made on the first
  launch and kept in the system keystore (Android Keystore / iOS Keychain), and
  the dataset is encrypted with it. Nothing is asked of you, and there is no
  passphrase to lose. The web build has no keystore, so it stores in the clear and
  Settings says exactly that rather than implying a protection a browser cannot
  give.
- **The lock is the phone's own.** Auto-lock is off until you turn it on; then
  unlocking asks the platform for its credential — fingerprint, face or the device
  PIN. An optional Allfold PIN (4–6 digits, stored only as a verifier) sits beside
  biometrics, and a wrong PIN costs a growing wait that survives a restart.
- **Analytics is consent-first, and off is off.** Settings › Privacy carries one
  switch, on by default and one tap to stop; turning it off tells the SDK to stop
  capturing, so it makes no requests at all. Events are allow-listed by name and
  property, counts are bucketed, and nothing identifies a person — there are no
  profiles, only an anonymous install.
- **Your financial data never leaves the device** except for the symbols sent to
  the price provider, the rates read from the FX feed, and a backup you ask for —
  to a file, or to your own Drive folder.
- **No server.** There is no Allfold backend holding your ledger, so there is
  nothing to breach. Sync, when a relay exists, is end-to-end encrypted with a key
  derived on the device.
- **Money is stored as integers**, so a total cannot drift and a rounding error
  cannot be used to hide a discrepancy.
- **Secrets are kept out of the repository**; `.gitignore` covers the usual
  suspects.

## Licence

Private. All rights reserved.
