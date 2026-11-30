# Allfold — Technical Requirements (TRD)

> Derived from `app/src`. Where this disagrees with the code, the code is right.
> Deep "why" for individual decisions lives in `AGENTS.md`.

## 1. Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Language | TypeScript | One language for the app and its tests. |
| UI | React Native + Expo | One codebase for web now and both app stores later. |
| Web renderer | React Native Web | The same components render in a browser; the web build is nearly free. |
| Charts | `react-native-svg`, hand-rolled in `ui/charts.tsx` | No chart dependency; keeps the app's original visual language. |
| Fonts | Satoshi, self-hosted via `expo-font` | No third-party font CDN. |
| Storage (web) | `localStorage`, behind a seam | Offline-first; there is no server. |
| Storage (native, later) | SQLite, behind the same seam | Swappable without touching a screen. |
| Tests | `node --test` on the logic modules | The logic is pure functions. |
| Typecheck | `tsc --noEmit` | Also the dead-code check (`--noUnusedLocals`). |

**Deliberate non-dependencies:** no navigation library (the route graph is small
enough to model directly), no state library (one React context), no chart
library, no analytics, no third-party runtime scripts.

## 2. Module layout (`app/src`)

```
types.ts              Domain types — the shape of the data, not the storage
data/
  currencies.ts       The 166 currencies, generated from ICU
  currencyMeta.ts     Names, symbols, flags, decimals, symbol placement
  categories.ts       The catalogue of default categories
  icons.ts            The icon and emoji sets
  demo.ts             The sample dataset (the seed)
  pieTemplates.ts     Ready-made pie targets
  walletTemplates.ts  Ready-made wallet presets
logic/
  money.ts            Minor-unit conversion, formatting, abbreviation
  finance.ts          Balances, totals, ledgers, reporting windows, allocation
  mutate.ts           The edits: add / edit / delete, each returning a Result
  store.ts            The one persisted blob; load / save / validate; seed
  storage.ts          The KeyValueStore seam
  rates.ts            FX: the hourly feed, caching, staleness, age label
  quotes.ts           Prices: the quote / search seam, parsing, staleness
  pie.ts              Pie maths: drift, rebalance, order sizing
  orderSize.ts        Sizing a rebalance order
  term.ts             Fixed-term maths (fixed deposits, treasury bills)
  text.ts             Small text helpers
state/
  AppState.tsx        The app-wide context: data, settings, derived totals, mutators
  nav.tsx             Tab + route-stack navigation state
ui/
  Root.tsx            The shell around the active screen; the phone frame
  shell.tsx           AppBar, Screen, TabBar (and the floating add button)
  components.tsx      Card, Row, Figure, Hero, HeroRow, Pill, …
  forms.tsx           Inputs, pickers, switches
  charts.tsx          Donut, Legend, Sparkline, TrendChart
  Text.tsx            The Text wrapper (applies the type ramp)
  ThemeProvider.tsx   light / dark / system; follows the system preference
  a11y.ts             Reduced-motion and accessibility helpers
  motion.tsx          Reduced-motion-aware transitions (screen fade, eased figure)
  Icon.tsx            The inline SVG icon set
  RateNote.tsx        The "rate is N hours old" note
  theme.ts            Design tokens: palettes, metrics, type, fonts
screens/              One file per screen (tabs, pushed screens, editors)
```

## 3. Domain model (`types.ts`)

The model is the spine of the product. Its rules:

- A **Wallet** holds **exactly one currency**; its accounts are all in that
  currency, so a wallet total is a plain sum — exact, not an estimate. The
  currency is the wallet's and the account follows it, so a wallet can never show
  one currency while holding an account in another.
- An **Account** is where money sits; its balance is in its own currency and is
  never converted in place.
- A **Holding** is a position inside an investment account: quantity, average
  cost, current price (a stand-in for a live quote), in the holding's currency.
  Optional `sector` (the pie's sector view) and optional `targetWeight` (absent =
  even split).
- A **Trade** is the *event* behind a holding; a holding is the *position*. They
  are separate because a position is a moving total an edit can change, while a
  trade is a fact that must not move. **Cash impact and FX rate are stored, not
  derived**, so a later rate change cannot rewrite what a trade cost.
- A **Transfer** is a **single record with two legs**, not two transactions — two
  could drift, and each would land in budgets and insight as though money had
  been spent. Each leg is in its own account's currency.
- **Categories** nest to any depth; a category may hold children of its own.
- A **Term** describes a fixed-term investment (fixed deposit, treasury bill):
  principal, face value, start, maturity, optional rate. There is no market price;
  value accrues from these.
- A **rate change** is a dated fact on an income holding: the annual rate that
  took effect from a date. The holding's `rate` is the rate in force now, and its
  `rateChanges` carry the earlier figures. Interest for a past period is worked out
  with the rate that was in force *then*, never the current one, so correcting a
  rate moves only the periods from the change onwards and leaves the entries
  already posted alone — the same rule as a trade, and for the same reason.

## 4. Money rules

- **Integer minor units.** `toMinor` / `fromMinor` (`logic/money.ts`) convert at
  the storage boundary. Nothing outside `store.ts` sees a minor unit; nothing
  inside it sees a decimal. This is what stops a double from drifting.
- **Decimal count is the currency's real one** (`CurrencyInfo.decimals`), from
  ICU — not assumed to be 2.
- **Conversion is display-only.** `conv` converts for showing; stored values stay
  in their own currency.
- **Symbol placement comes from ICU.** A hard-coded symbol-after list (the old
  prototype's `SYMBOL_AFTER`) is a regression.

## 5. Persistence

- **One blob**, under the key `allfold.data.v1` (`store.ts` → `DATA_KEY`). The
  dataset is small (thousands of rows), read whole on open, and one write is
  atomic where several are not.
- The **stored shape** is flat (minor units, currency alongside), distinct from
  the domain types the screens use: `loadData` produces domain shape, `saveData`
  consumes it, `toStored` / `fromStored` convert.
- **Validation on read.** `parseStored` rejects anything that fails a shape or
  version check; a blob it cannot read falls back to the seed. A preference that
  fails to parse is treated as unset rather than thrown.
- **Schema version** is carried in the blob (`version: 1`). A blob written before
  a field existed is treated as version 0 and topped up on load — see
  `CATALOGUE_VERSION` and `mergeCatalogue`.
- **The seam** is `KeyValueStore` (`storage.ts`): `get` / `set`. Web uses
  `localStorage`, with a memory fallback for private-mode Safari which throws on
  write; native will use SQLite behind the same interface.

## 6. Network seams

Two network features, each isolated to one module so it can be replaced or
disabled:

- **FX — `logic/rates.ts`.** `api.exchangerate.fun` (no key, CORS-enabled, all 166
  currencies). Cached with a TTL (`RATES_TTL_MS`, 1h); `isStale` / `ageLabel`
  say how old a rate is. `loadRates` reads cache → network with a seed fallback
  (`seedRates`), so the app works offline. The cache and the background refresh
  are platform-split (`logic/ratesRuntime.ts` / `.native.ts`): web uses Cache
  Storage (shared with the service worker's periodic sync); a device uses SQLite
  (`logic/ratesDb.ts`) and registers no background task — registering one crashed
  the app at start-up on Android, so the device refreshes on open and on
  foreground only, plus the 1h timer while open.
- **Prices — `logic/quotes.ts`.** `api.twelvedata.com`. Price tracking is
  **always on** (not a user setting). Quote TTL 5 minutes; `isQuoteStale` /
  `quoteAgeLabel` / `wantsRefresh` govern freshness; `DELAY_NOTE` states plainly
  that free feeds are delayed. `parseQuoteResponse` / `parseSearchResponse` are
  pure and tested.

Both are "one swappable function" seams — what makes later encryption and a
native build swaps rather than rewrites.

## 7. State and navigation

- **App state** is a single React context (`state/AppState.tsx`) holding the data,
  the persisted `Settings`, the derived totals, and every mutator
  (`addTransaction`, `addTransfer`, `addHolding`, `recordTrade`, …), each
  returning a `Result`. No state library.
- **Navigation** is modelled directly (`state/nav.tsx`): five tabs and a **route
  stack** for pushed screens and modal editors. A stack because an editor opened
  *from* an account must close back to that account. Switching tabs clears the
  stack.
- **Editor routes** encode their target in the id string: `new:` means create,
  and the colon-separated parts carry the parent, currency, kind, symbol and
  off-market flag (`Root.tsx` → `editorTarget`).

## 8. Rendering and theming

- Three themes (`light` / `dark` / `system`); the app **follows the system
  preference by default**, with light and dark one tap away in Settings.
- Every colour is a named token in `ui/theme.ts`; a component never hard-codes a
  hex value, so a theme change is a data change. Palette, metrics, type ramp and
  font weights are all tokens.
- On web the app renders inside a fixed 390×844 phone frame (`Root.tsx`) so the
  mobile layout is what you see.
- The hero is one **flat** brand blue (`#2f6bff`) with its own foreground
  constants (`HERO_INK` / `HERO_POS` / `HERO_NEG`), because the theme's green and
  red are chosen for a light ground, not this blue.

## 9. Quality gates

- `npm run typecheck` — `tsc --noEmit` clean (also catches unused imports).
- `npm test` — `node --test tests/*.test.mjs`; the logic modules are covered by
  pure-function tests.
- Contrast — the `allfold-verify` skill ships a WCAG walker
  (`scripts/contrast.mjs`). **Caveat:** by default it seeds no data and skips the
  hero, so it audits the onboarding screen only unless seeded.

There is **no CI workflow** in the repo; these gates are run by hand.
