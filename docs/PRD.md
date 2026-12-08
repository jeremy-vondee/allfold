# Allfold — Product Requirements (PRD)

> Derived from `README.md`, `AGENTS.md` "Locked decisions" and the running app.

## 1. What this is

Allfold is a **private, offline-first multi-currency wallet and investment
tracker** for anyone with money spread across several currencies and accounts.
It does many currencies, many accounts, budgets, reports and investments —
without giving anyone your data.

Built as an **installable web app (PWA) first** — it runs in a phone browser and
can be added to the home screen — then packaged for the App Store and Play Store
from the same codebase.

## 2. Who it is for

It is built for **anyone** managing money across several currencies and accounts,
not for one person. Jeremy is the first user and the product owner — not a mobile
developer — and he drives requirements by using the app and reporting what looks
wrong. The design target is a person with several currencies and several
accounts, some investments held by hand, who does not want that data in the
cloud.

## 3. The product's spine

1. **Every currency is its own ledger.** Amounts are held per currency and
   **converted for display but never silently mixed**. A wallet holds exactly one
   currency; a pound wallet and a euro wallet are two wallets.
2. **Money is exact.** Amounts are stored as **integer minor units** (pence,
   cents), so sums never drift. A currency's decimal count is its real one — the
   yen has none, the Kuwaiti dinar has three.
3. **One codebase, everywhere.** React Native + Expo + TypeScript, on web now
   and both app stores later, without a second rewrite.
4. **Nothing leaves the device** except what a network feature needs — the
   symbols sent to the price provider, and a backup when the user asks for one.
5. **Investments are read-only tracking.** No order placement, no broker linking.

## 4. Scope

### 4.1 Built

- **Onboarding** — choose your first currency (it becomes your primary) plus any
  others, in one grid; full or shortened large amounts.
- **Wallets** — add, edit, delete; each shows its total; a combined view shows an
  estimated net worth with the portfolio on top.
- **Accounts** — balances in their own currency, with an account screen listing
  that account's transactions.
- **Transactions** — income and expense, with user-managed categories.
- **Transfers** — between two accounts, including across currencies; the rate and
  converted amount are shown and the arriving figure is editable.
- **Multiple currencies** — 166, each with correct names, symbols and decimals;
  market exchange rates refreshed every few minutes; the age of a rate is always
  shown.
- **Budgets and planned payments** — a category against a monthly limit, with a
  bar that turns amber near the limit and red past it, and the payments you
  expect. Both are editable: a budget's limit and category, and a payment's
  payee, amount, currency, category, date and frequency, added, changed and
  deleted from the Budgets tab.
- **Invoices** — what someone owes you: a person, an amount and a due date, in its
  own currency, marked paid when the money arrives. Shown beside planned payments,
  on by default. The "who still owes me, and when is it due?" answer, per
  currency — a pound invoice and a naira invoice are never summed into one
  figure. Any invoice can be **saved as a PDF** to send to the person who owes
  you: a clean one-page document with the amount, the due date and a note, and
  the issuer's own name if they have given one. A fuller invoice can carry more —
  the client's contact details, a tax reference, payment terms, a PO number —
  behind a "More details" section the user opens only when they want it, so a
  simple invoice stays a name, an amount and a date. Any invoice can also be
  **saved as a CSV** to open in a spreadsheet, so the same facts can
  be sorted, summed or handed to an accountant. Both files are written in the
  browser with no server and no library — the same way the app writes a backup —
  so they work offline like everything else.
- **Insight** — six pages over one set of filters: spending by category, a monthly trend, per-currency totals,
  period comparison, a cash-flow forecast. The window is the named periods (this
  month, last month, last 3/6/12 months, this year, last year, all time) or a
  custom one the user types (a number of days, weeks, months or years); the
  comparison is the previous period, the same window a year earlier, or a window
  ending on a past date.
- **Investments** — holdings across stocks, ETFs, funds, money markets and crypto,
  each in its own currency; market search plus a hand-entry fallback.
- **Pies** — a target mix of an investment wallet's **stocks**, with drift and
  buy/sell suggestions (never executed for you). A pie is optional: a wallet can
  hold investments with none, and nothing pie-related is shown.
- **Price tracking** — always on; prices track continuously.
- **Themes** — follows the system preference by default; light and dark one tap
  away.
- **Privacy** — an eye in the bar blurs every figure at once.
- **Notifications** — a budget that turns amber or red raises a notice, and a
  planned payment raises a reminder before it falls due, each with a user-set
  lead time.

### 4.2 Not built yet

- **Import and export are built.** Import reads CSV/QIF/OFX/XLSX/JSON, takes
  multiple files at once and **works out each file's currency from the file
  itself** — an OFX `<CURDEF>` tag, a currency code or symbol in the file — rather
  than asking; when that currency has no account yet it **creates one** (a wallet
  and an account in that currency, typed from the file), so a foreign-currency
  file is never a dead end and its amounts are not booked into the primary
  currency. Each format has a downloadable sample file so the shape is visible
  before the user's own file is tried. The samples also appear on the Wallets home
  screen while the ledger is empty, so a first-time user can download one and open
  Import. Export writes the
  whole dataset to a plain JSON backup file and restores one back, replacing what
  is on the device; a sample backup is offered so a restore can be tried without
  risking the user's own data. The backup file is **not encrypted** yet — that
  arrives with the security work.
- **No accounts or sync** — no sign-in, no encryption, no lock screen. Data lives
  in this browser or device only.
- **No cloud backup yet** — Google Drive and Dropbox are planned.
- **Installable PWA, no native build.** A manifest, home-screen icons and a
  service worker make the app installable and usable offline. There is no native
  App Store / Play Store build yet.
- **Insight takes any window.** The named periods, or a custom one the user types
  — a number of days, weeks, months or years — compared against the previous
  period, the same window a year earlier, or a window ending on a past date.
- **Prices are delayed, not live** — a quote carries when it last moved.

### 4.3 Deliberate non-choices

- **No broker linking of any kind.** Positions are entered by hand; linking a
  brokerage is not worth the risk.
- **No third-party scripts, ever.** Every third-party script is an XSS foothold
  in a finance app. No analytics, no trackers.

## 5. Locked decisions

Settled; changing one is a product decision, not an implementation detail. Full
reasons in `AGENTS.md` → "Locked decisions".

| Topic | Decision |
|-------|----------|
| Name | Allfold |
| Audience | Anyone with money across several currencies |
| Platform | Installable PWA first, then iOS + Android from one codebase |
| Stack | React Native + Expo + TypeScript; local SQLite; offline-first |
| Budget | £0 — free tiers only |
| Currency | User picks their first currency; that becomes the primary. No built-in default. 166 selectable, each its own ledger |
| Transactions | Manual entry only; no bank sync |
| Investments | Read-only tracking; no order placement; no broker linking |
| Pies | Optional per wallet; created one at a time, each reviewed |
| Auth | Google OAuth (OAuth 2.0 + OIDC) |
| Security | Deferred to the native phase; storage sits behind a seam now |
| Backup | To the user's own Google Drive or Dropbox |
| Sync | User-selectable in Settings: auto-sync, or never |
| Notifications | Budget amber/red alerts and upcoming-payment reminders, each with a user-set lead time |
| Auto-lock | Selectable (Immediately … Never); default 1 min + lock on background |
| Wipe after failed attempts | Setting exists; default OFF |
| Unlock | Biometric/passkey first, PIN fallback |
| Flip to hide | Yes — motion sensors, foreground only |
| Themes | light / dark / system; follows the system preference by default |
| Price tracking | Always on — not user-switchable |
| Import | Multiple files at once; the app **detects each file's currency** from the file (OFX `<CURDEF>`, a code or symbol in the file) and **creates the account** when the currency has none, so a foreign-currency file is not a dead end and its amounts keep their own currency. CSV (mapping wizard) → QIF → OFX → XLSX → JSON. A downloadable sample file per format, so the shape is visible before the user's own file is tried; the samples also appear on the Wallets home screen while the ledger is empty |
| Export & backup | Writes the whole dataset to a single plain JSON file the user keeps, and restores one back, replacing what is on the device. A sample backup is offered so Restore can be tried safely. Not encrypted yet |
| Insight | The user picks the window: named periods, or a custom time frame of their own (e.g. 4 days, 2 weeks, 2 years); and can compare against a past date |

## 6. The standing amendments

Always in force; they refine how the wallet/investment model is presented:

1. The **investment wallet is listed in the Wallets tab**, with the others.
2. The **allocation pie is stocks-only** — a target weight on an ETF, fund or coin
   would say something the user did not mean.
3. **Non-stock investments may be held in other currencies.**
4. **Demo data must show all of the above.**
5. **The theme follows the system preference** by default (this replaces the
   earlier "dark by default" amendment).

## 7. Success criteria and non-functional requirements

- Totals never drift (integer minor units; one ledger per currency).
- Opens and works with no network; a corrupt save falls back to sample data
  rather than refusing to open.
- WCAG **AA** contrast throughout, in both themes.
- **Privacy:** nothing leaves the device except symbols sent to the price
  provider, and a backup when the user asks for one. No analytics, no trackers,
  no third-party scripts.
- **Resilience:** a half-written or hand-edited save is validated on read; what
  fails a check is dropped, and an unreadable blob falls back to the seed.
- **Portability:** the storage and market-data layers are each a single swappable
  seam, so a native build and later encryption are swaps, not rewrites.
