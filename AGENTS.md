# AGENTS.md — Allfold

Project memory for future sessions. Keep this current.

## What this is

Allfold — a multi-currency wallet + investment tracker PWA. Private repo under
`jeremy-vondee/allfold`. Built with the user (Jeremy) iteratively; he is not a mobile developer,
so explain decisions in plain language and never assume he knows tooling.

## Locked decisions (do not re-litigate without asking)

- **Name:** Allfold
- **Platform:** PWA first, then App Store + Play Store from the same codebase. Both iOS and Android.
- **Stack:** React Native + Expo + TypeScript. Local SQLite. Offline-first.
- **Budget:** £0. Only free tiers.
- **Transactions:** manual entry only for now. No bank sync.
- **Currencies:** user-selectable, with a display currency that converts all wallets.
- **Trading 212:** **no account linking** — Jeremy decided it's not worth the safety risk.
  Investments are entered manually. (T212 was briefly a theme preset; Jeremy had it removed —
  see Themes below.)
- **Investments:** read-only tracking. No order placement. Asset types: stocks, ETFs, mutual
  funds, money markets, crypto, bonds.
- **Auth:** Google OAuth (OAuth 2.0 + OpenID Connect / "Sign in with Google").
- **Security:** deferred to the native phase. Build storage behind a small `crypto` seam now
  (no-op today) so encryption is a swap, not a rewrite later.
- **Sync:** required — data must appear on any device after login. Zero-knowledge E2EE.
  Auto-sync (push on change, pull on open). No manual sync button.
- **Auto-lock:** user-selectable (Immediately / 30s / 1 min / 5 min / 15 min / Never).
  Default 1 min + lock on background.
- **Wipe after failed attempts:** build the setting, default OFF.
- **Unlock:** biometric/passkey first, PIN fallback.
- **Flip to hide:** yes, T212-style. Motion sensors foreground-only.
- **Themes:** light / dark / system only. System preference respected from the start. A T212
  preset was built and then removed at Jeremy's request — do not re-add it.
- **Import:** CSV (with mapping wizard) → QIF → OFX → XLSX → JSON.
- **Feature parity target:** all Wallet by BudgetBakers features (see README roadmap).

## Frameworks — considered and settled

Jeremy asked what frameworks could speed the work up. The stack stays
React Native + Expo (locked above). This is the list of what was compared, so
a future session does not re-open it. Versions checked 2026-11-06.

**Inside the stack** — the pick-one decisions, and the low-ceremony choices
for a solo, non-mobile developer:

| Need | Chosen | Alternatives |
|------|--------|--------------|
| Navigation | Expo Router (58.x) | React Navigation |
| Styling | NativeWind (4.x) | Tamagui (3.x), gluestack, plain StyleSheet |
| Database | expo-sqlite (58.x) + Drizzle (0.45.x) | WatermelonDB, Realm |
| Server data | TanStack Query (5.x) | SWR |
| App state | Zustand | Jotai, Redux Toolkit |
| Charts | victory-native / react-native-svg | Skia, gifted-charts |
| Forms | react-hook-form + zod | — |
| Tests | Jest + RNTL, Maestro for flows | — |

**Whole frameworks** — all active as of 2026-11-06 (verified via GitHub API,
not from memory). Star counts are a liveness signal, not a quality one:

| Framework | Language | Stars | Licence |
|-----------|----------|-------|---------|
| Flutter | Dart | 181k | BSD-3 |
| React Native | C++/JS | 127k | MIT |
| Tauri | Rust | 113k | Apache-2.0 |
| Dioxus | Rust | 40k | Apache-2.0 |
| egui | Rust | 32k | Apache-2.0 |
| iced | Rust | 32k | MIT |
| Quasar | JS/Vue | 27k | MIT |
| NativeScript | TS | 26k | MIT |
| .NET MAUI | C# | 23k | MIT |
| Compose Multiplatform | Kotlin | 19k | Apache-2.0 |
| Framework7 | JS | 19k | MIT |
| Capacitor | TS | 17k | MIT |
| Lynx | C++ | 15k | Apache-2.0 |
| Uno Platform | C# | 10k | Apache-2.0 |
| Onsen UI | JS | 9k | none listed — last push Jun 2026, slowing |
| Skip | Swift | 3k | Apache-2.0 |

Only two were ever realistic alternatives: **Flutter** (different language,
full rewrite) and **Capacitor** (wrap the existing web app, keep 100% of the
prototype). Jeremy chose to keep the locked stack, so both are rejected.

**Why the split matters:** roughly 60% of `app.js` is logic with no markup
(money, currency, forecast, portfolio) and ports as-is; about 40% is HTML
strings that become components. The framework choice therefore does not
affect the majority of the work — the money logic is portable either way.
Extracting it into plain TypeScript is the one step that is correct under
every path, and is worth doing before any framework work starts.

## Can a native app be previewed in this workspace?

**Yes — proven, not assumed.** Tested 2026-11-06 with a throwaway Expo app.

The prototype previews because `serve.py` serves static files on port 12000,
which the workspace proxy exposes at `work-1-...`. A React Native app can be
previewed the same way, because Expo can compile to a static web bundle:

    npx expo export --platform web     # writes dist/ (index.html + JS bundle)

Serve that `dist/` on a port and it renders in the browser exactly like the
prototype. Verified end to end: the bundle built (387 KB), mounted React, and
**responded to a tap** — a counter went 0 → 2 with no JS errors. So the native
app can be shown in a browser at every step, not only on a device.

Two things that are **not** possible here, and will need a device or a cloud build:

- **No Android emulator.** `/dev/kvm` does not exist, so there is no hardware
  acceleration. An emulator would crawl or fail outright.
- **No iOS simulator.** That needs macOS, which this is not.

So the loop is: build for web, preview in the browser, and check real native
behaviour on a physical device via Expo Go (scan the QR from `npx expo start`).

Two gotchas found while testing:

- `package.json` `main` must point at an entry that calls
  `registerRootComponent(App)` (Expo's default `index.js`). Pointing `main`
  straight at the component file builds fine but mounts **nothing** — the page
  stays blank and the only clue is the `<noscript>` text.
- Both work ports are usable: 12000 → `work-1-...`, 12001 → `work-2-...`
  (confirmed). So the prototype and a native preview can run side by side.

## Verified research (do not redo)

- **Trading 212 official API exists** (beta): `/equity/positions`, `/equity/pies`,
  `/equity/account/summary`, `/equity/history/*`, `/equity/metadata/instruments`.
  Invest + Stocks ISA only (not CFD). Primary currency only — no multi-currency.
  Unused now (no linking) but relevant if that changes.
- **Yahoo Finance blocks browser requests** — no CORS headers. Cannot be used from a PWA.
- **Free data sources that DO work from a browser (verified `access-control-allow-origin: *`):**
  Twelve Data (800/day, 8/min, free key), Finnhub (60/min, free key), CoinGecko (crypto, no key),
  Frankfurter (ECB FX, no key), exchangerate-api (FX, no key).
- **Alpha Vantage free tier is only 25 requests/day** — too low to use.
- **True live streaming is not free.** Poll every 1–5 min; looks live for personal use.
- **Google Drive `drive.appdata` scope is NON-SENSITIVE** — no Google verification needed.
  Dropbox has an equivalent "App Folder" scope. iCloud/CloudKit JS is painful in a PWA — defer to native.
- **Cloudflare Workers free:** 100,000 requests/day, no per-second limit.
- **Turso free:** 100 databases, 5 GB, 500M reads/month.
- **DeviceMotionEvent.requestPermission()** requires HTTPS and an iOS user gesture.
- **PWA limits:** no Secure Enclave/Keystore, IndexedDB not encrypted at rest by default.
  Native is needed for hardware-backed keys.
- **QIF is an open spec**; support it alongside CSV.

## GitHub / tooling gotchas

- The `GITHUB_TOKEN` is a **fine-grained PAT with admin on existing repos but CANNOT create
  repositories** (`403 Resource not accessible by integration`). Jeremy must create new repos
  in the GitHub UI; then push with the existing token.
- Git identity in this workspace defaults to `openhands <openhands@all-hands.dev>`.
  Add `Co-authored-by: openhands <openhands@all-hands.dev>` to commits.

## Repo conventions

- `prototype/` — Phase 0 static HTML/CSS/JS clickable prototype. No build step, no dependencies.
- Keep commits small and focused. Never commit secrets (`.gitignore` covers the usual suspects).
- No third-party scripts anywhere — each one is an XSS foothold in a finance app.

### Prototype file layout

`prototype/` is split by responsibility. Each file opens with a banner saying
what belongs in it — keep it that way when adding code.

| File | Holds |
|------|-------|
| `data.js` | Demo data only: currencies, wallets, accounts, holdings, instruments, transactions, budgets, planned payments. No logic. |
| `js/state.js` | `BUILD` and `S` — the one mutable store. |
| `js/money.js` | `conv`, `fmt`, `figure`, `abbr` — conversion and formatting. Pure. |
| `js/ui.js` | `$`, `esc`, the icon set `I`, status/app/tab bars, ticker badges, toast. |
| `js/finance.js` | Derived figures, period ranges, per-currency totals, currency ledgers. |
| `js/charts.js` | Donut, sparkline, trend chart, comparison rows. |
| `js/screens.js` | One function per screen, each returning an HTML string. |
| `js/sheets.js` | The bottom sheets. |
| `js/actions.js` | State changes, forecast helpers, lock screen. |
| `js/app.js` | `render()`, flip-to-hide, boot. Loaded last. |

These are **classic scripts sharing one global scope, not ES modules** — so
`index.html` still opens from `file://` and the test shim needs no import
machinery. The cost: **load order matters.** A file may only use what an
earlier file declared. The order is the table above, and both `index.html`
and the `FILES` array in `test.js` list it — change all three together.

Rule of thumb for where new code goes: pure calculation → `money.js` or
`finance.js`; a reusable piece of markup → `ui.js` or `charts.js`; a whole
screen → `screens.js`; anything that mutates `S` → `actions.js`.

## Testing the prototype

```bash
cd prototype && python3 -m http.server 12000   # then open http://localhost:12000
```

There is no test framework yet. To smoke-test that every screen renders without throwing:

```bash
cd prototype && node -e "
const fs=require('fs');
const store={};
global.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v};
const el={innerHTML:'',appendChild(){},remove(){},focus(){},setSelectionRange(){}};
global.document={addEventListener(){},querySelector:()=>el,createElement:()=>({...el})};
global.window={matchMedia:()=>({matches:false}),addEventListener(){}};
global.setTimeout=()=>0;
const code=fs.readFileSync('data.js','utf8')+'\n'+fs.readFileSync('app.js','utf8')+
  '\n;module.exports={screenWallets,screenWallet,screenAccount,screenHolding,screenInvest,screenBudgets,screenReports,screenSettings,screenLock,sheetAdd,sheetInstrument,WALLETS,ACCOUNTS,HOLDINGS};';
const m={exports:{}}; new Function('module','exports',code)(m,m.exports); const A=m.exports;
const t=[['wallets',()=>A.screenWallets()],['invest',()=>A.screenInvest()],['budgets',()=>A.screenBudgets()],['reports',()=>A.screenReports()],['settings',()=>A.screenSettings()],['lock',()=>A.screenLock()],['sheetAdd',()=>A.sheetAdd()],['sheetSearch',()=>A.sheetInstrument()]];
A.WALLETS.forEach(w=>t.push([w.id,()=>A.screenWallet(w.id)]));
A.ACCOUNTS.forEach(a=>t.push([a.id,()=>A.screenAccount(a.id)]));
A.HOLDINGS.forEach(h=>t.push([h.id,()=>A.screenHolding(h.id)]));
let f=0; for(const [n,fn] of t){ try{const h=fn(); if(!h||h.length<50) throw new Error('empty'); if(/undefined|NaN|\[object/.test(h)) throw new Error('bad value');}catch(e){f++;console.log('FAIL',n,e.message);} }
console.log(f?f+' FAILURES':'All '+t.length+' screens OK');
"
```

## Known prototype limitations (intentional)

- The browser automation tool does not dispatch `input` events, so typing in the stock search
  will not visibly filter when driven by that tool. The filter logic itself is correct and
  unit-tested; verify it by hand in a real browser.
- Sheets are appended to `.phone` (not `#app`) so they stay inside the phone frame — re-rendering
  `#app` does not destroy an open sheet.

## Allfold prototype — working notes

### Serving it
Run `python3 prototype/serve.py 12000`, never `python -m http.server`.
Plain `http.server` lets the browser cache `index.html`, which then keeps
loading an old `app.js` even after the source changes. `serve.py` sends
`no-store`, so a reload always picks up the current files. If a change
appears not to land, this is almost always the cause — check the build
stamp at the bottom of Settings before debugging anything else.

Bump all three together when editing: `?v=N` in `prototype/index.html` (every
script tag), `BUILD` in `prototype/js/state.js`, and the `?v=` on the CSS link.

### Currency rule
Every currency is a separate ledger. Balances, transactions and totals are
never added across currencies. Where a single figure is unavoidable (the
combined estimate on Wallets), it is labelled as a converted estimate.
`CURRENCIES_PRESENT()` lists currencies that actually have transactions;
`activeCurrencies()` lists what the user added in `S.activeCurrencies`.
Accounts carry their own currency, so any wallet/account picker must filter
by currency first.

### Testing
`prototype/test.js` is the suite — run `node test.js` from `prototype/`. It
concatenates the files listed in its `FILES` array (same order as
`index.html`) and evaluates them in Node with a small shim for
`localStorage`, `document` and `window`. Stub `document.querySelector` so
`#app` returns an element, and only return inputs for ids actually present
in the rendered HTML — a stub that returns `null` for `#app` or an element
without `value` throws inside `renderSheet`. Sweep every screen, every
wallet x currency, and the report matrix (currency x wallet x period x trend).

### Type
Satoshi is self-hosted from `prototype/fonts/` (four woff2 files, ~100 KB
total), not loaded from a CDN — a finance app should not depend on a
third-party font host, and this keeps it working offline. Fontshare ships
400/500/700/900 only, so the `@font-face` blocks declare ranges
(`font-weight: 600 800`) rather than letting the browser synthesise a fake
bold for the 600/650/750 weights used in the UI. Check the licence before
shipping commercially.

The centre "+" in the tab bar is an inline SVG, not a text glyph. A typed
"+" sits above the baseline, so centring it depends on the font's metrics —
it was 1px high with the system font and would drift again with any font
change. The SVG is centred in its own 24x24 viewBox, so it stays put.

`serve.py` maps `.woff2` to `font/woff2`. Some Python builds serve it as
`application/octet-stream`, which makes the browser refuse the font.

### Tab bar notch
The notch is a half-disc of page background (`--bg`) hanging from the bar's
top edge, painted by `.tabbar::before`. Painting beats masking here: a
`mask` on the bar clips descendants, which would erase the button sitting in
the notch. Because it uses `--bg` it follows the theme for free.

The bar has **no** `border-top`. The notch cuts through the top edge, so a
line drawn across it shows as a stray stroke behind the button.

The add button is `position: absolute; left: 50%` rather than a sixth flex
slot. As a slot it landed on the 3rd of 6, i.e. 41.7% across the bar — never
centred. Out of the row, the five real tabs split the width evenly and the
button shares the notch's axis. Its width is set so the half-disc is still
wider than the 46px button at the depth the button reaches (23px below the
top edge); a narrower notch clips the button's sides.

`test.js` checks this geometry against the CSS, since the layout itself only
exists in the browser.

### State colours
`.pos`/`.neg` need `!important`. They are applied alongside `.s`, and
`.row .amt .s` is a more specific selector that also sets `color` — without
it every "+£4,710.77 this month" silently rendered grey. `test.js` guards
this, because the markup looks correct while the colour is wrong.

### Ticker logos
Real logos live in `prototype/logos/` (PNG, ~72 KB for 15 files) and are
matched by symbol via `LOGO_SYMBOLS` in `data.js`, generated from what is
actually on disk so the two cannot drift. The provider had no logo for 10 of
the 25 catalogue symbols — the index ETFs and most crypto — so the monogram
fallback is the common case, not an error state. `tickerBadge()` also falls
back on `onerror`, which covers a new instrument added without a file.
Logos sit on a white tile because the PNGs assume a light background.
Fetched from `assets.parqet.com/logos/symbol/<SYMBOL>`. These are company
trademarks, so this is fine for a prototype but the real app should get them
from whatever market-data provider it settles on (which should also supply
prices) rather than shipping a folder of images. Re-check the terms before
shipping commercially.

### Cash-flow forecast
`plannedFor()` filters to `FORECAST_DAYS` (30) from `TODAY` and sorts by due
date; `plannedLater()` counts what falls beyond it, and the card states that
count so "next 30 days" is visibly a subset of the planned list. The earlier
version summed every planned payment regardless of date, so the label was a
lie. Amounts are only ever totalled within one currency — `plannedAmount()`
converts solely for the "all currencies" view, which is labelled an estimate.

### Hero cards
Each tab's hero card is built by `heroRow()` so the figures under the total
share one layout. A hero sits on `--brand-grad`, so the sign colour comes
from a class (`.card.hero .pos/.neg`) rather than an inline colour — the
light-theme `--pos`/`--neg` greens and reds are unreadable on the gradient.
The invest hero used to hardcode `#7ff2b3`/`#ffb3b8`; it now uses the theme.

`.card.hero .row2` is a grid of `minmax(0,1fr)` tracks, not `1fr`. A grid
track defaults to min-content width, so a long figure (NGN in the millions)
would stretch the row past the card. `minmax(0,...)` lets the track shrink
and the number wrap. `heroFigure()` abbreviates a figure longer than 12
characters (`24.5m ₦`) and shows the full value after it, because a
converted NGN balance runs to 13 digits.

`conv()` short-circuits when the source and target currency are equal. The
multiply/divide round trip is not exact (`1 / 0.74 * 0.74 !== 1`), so the
identity case has to be exact or converted totals drift in the last digits.
This is also why `moneyIn()` was removed — it took an already-converted
value and converted it again, which showed an NGN portfolio of 47 billion
instead of 47 million. Pass `fmt()` a value already in `S.currency`, or
`fmt(conv(v, cur), S.currency)` for one that is not.

### Themes
Three: `light`, `dark`, `system`. The Trading 212 preset was removed. A
stored `af-theme` that is no longer valid is migrated to `light` at boot,
otherwise the selector would show nothing selected.

The theme block in Settings is `.themesec`, not a `.setrow` with a bare
`.chips` row under it — that left the chips flush against the divider.

### Writing an amount
Every displayed amount goes through `figure(v, cur, room)` — never `fmt()` or
`abbr()` directly. It makes one decision: exact, or shorthand such as 24.5m.
Two rules, in order:

1. If the full figure is wider than `room` (the container's width in
   characters), shorten it. A clipped number is worse than a short one, so
   this happens whatever the setting says.
2. Otherwise, shorten only if "Short numbers" is on *and* the amount is at
   least `BIG` (10,000). Below that, everyday amounts stay exact — £1,850
   is not "1.9k", and turning the setting off must never lose precision a
   reader needs.

`room` is `HERO_ROOM` (12) for the big number at the top of a card and
`ROW_ROOM` (15) for a list row. `heroFigure()` is `figure()` plus the exact
value in brackets, so a shortened hero total never hides the real number.

`fmt()` and `abbr()` are still used internally — `fmt()` by `figure()` to
measure, `abbr()` to build the shorthand — but a new display site should
call `figure()`. `money()` and `fmtShort()` are gone; `money()` was an alias
for `fmt()` and `fmtShort()` was never called.

The setting is `S.settings.shortNumbers`, default on, toggled in Settings
under Appearance.

## Allfold native app (app/)

The PWA/native build lives in `app/`, alongside the `prototype/` design reference.
Expo + TypeScript + React Native Web. Preview by exporting and serving statically.

### Layout
- `src/logic/money.ts` — conversion and formatting. Pure; rates passed in, never imported.
- `src/logic/rates.ts` — live FX fetch/normalise/cache. **The inversion happens here and only here.**
- `src/logic/finance.ts` — totals and aggregations. Pure; takes a `FinanceData` snapshot.
- `src/logic/store.ts` — the local dataset: stored<->domain conversion, minor units,
  validation, seed, load/save. The only file that converts to minor units.
- `src/data/currencyMeta.ts` — GENERATED. All 166 currencies. Do not hand-edit.
- `scripts/gen-currencies.mjs` — regenerates the above from ICU. `node scripts/gen-currencies.mjs`
- `src/state/AppState.tsx` — the one store, shared by context.
- `src/state/nav.tsx` — tab + pushed-route navigation.
- `src/ui/theme.ts` — design tokens (light/dark/system) copied from the prototype.
- `src/ui/shell.tsx` — status bar, app bar, tab bar, and `Screen` (bar + body).
- `src/ui/Text.tsx` — the only place `Text`/`TextInput` should be imported from. See below.
- `src/ui/charts.tsx` — donut, sparkline, trend, drawn with react-native-svg.
- `src/screens/` — Wallets, Wallet, Account, Holding, Invest, Budgets, Reports,
  Settings, Currency, AddSheet.

### The design reference is the source of truth — with one exception
`prototype/` is what the app is meant to look like. Port it faithfully. But the
prototype has bugs, and copying them faithfully copies the bug:
- **The centre add button.** The prototype positions it absolutely on the centre
  line, raised so it straddles the bar's top edge. In `app/` it is absolute too
  (`tabAdd`), but with a measured gutter on the two tabs either side
  (`tabBeforeAdd` / `tabAfterAdd`, 34px): the raised 56px circle is wide enough to
  clip the middle tab's icon without one. The gutter is what lets the button be
  centred *and* not cover a label — do not remove it without re-measuring.
- **`SYMBOL_AFTER = ['NGN','JPY']`.** Wrong. ICU puts the symbol first for all 166
  currencies in en-GB; the prototype's "1,850,000.00 ₦" is not how naira is written.
  `gen-currencies.mjs` now derives placement from ICU. There is a regression test.
- **Symbol-first only.** Anything that re-adds a hard-coded symbol-after list is a
  regression.

### Commands
- `npm test` — 192 tests, no network. `node --test "tests/*.test.mjs"` also works.
- `npx tsc --noEmit` — typecheck.
- `npx expo export --platform web` — writes `dist/`.
- Serve: `npm run preview` (runs `python3 -m http.server 12000 --bind 0.0.0.0
  --directory dist`). Reachable through the workspace proxy, port 12000.

### The preview link is port 12000 — serve there or the proxy 502s
The workspace exposes two proxied hosts, and each maps to **one fixed port**:

| Public host | Must be served on |
|---|---|
| `https://work-1-zimmrclfluiinzut.prod-runtime.all-hands.dev/` | `12000` |
| `https://work-2-zimmrclfluiinzut.prod-runtime.all-hands.dev/` | `12001` |

Serving on `8099` (or any other port) gives a **502 Bad Gateway**, because the
proxy has nothing to forward to. A dead or restarted `http.server` does the same,
so re-check with `curl -s -o /dev/null -w "%{http_code}" http://localhost:12000/`
— a `000` means nothing is listening. `python3 -m http.server` is not supervised
here; it stays up only for the life of the process, so restart it after a
workspace restart. `nohup ... &` and check the code is `200` before sharing the
link.

### Storage (Phase 2 — done)
The app used to open on `demoData()`: read-only, nothing saved. It now loads a
dataset from `logic/store.ts`, which reads and writes one blob through the
`KeyValueStore` seam (`logic/storage.ts`) under the key `allfold.data.v1`.

- **Money is stored as integer minor units.** `toMinor`/`fromMinor` in `money.ts`
  are the only conversion. Nothing outside `store.ts` should see a minor unit;
  nothing inside it should see a decimal. This is what stops a balance built from
  stored decimals drifting (ten stored 0.10s sum to 0.9999999999999999).
- **The stored shape is flat** (`balanceMinor`, `amountMinor`, `avgMinor`), not the
  domain shape. `toStored`/`fromStored` convert; `loadData` produces the domain
  shape, `saveData` consumes it. A transaction's currency is looked up from its
  account, never repeated, so the two cannot disagree.
- **Everything read is validated.** A bad row is dropped, not trusted; a blob with
  no wallets, a wrong `version`, or unparseable JSON falls back to the seed. Losing
  edits beats a broken screen.
- **The seed is written back on first run**, so the next load is a real read and
  `seeded` (returned by `loadData`) distinguishes a fresh install from real data.
- `withContext(loaded, displayCurrency, rates, today)` attaches the live rates and
  the current day — rates are not stored, because a stored rate is a stale rate.

When this grows past a few thousand rows, the swap is SQLite behind the same
`KeyValueStore` shape — `store.ts` is the only file that changes.

### Editing (Phase 3 — done)
The app was read-only in practice: you could look at the seeded data but not
change it. Accounts, wallets, categories, transactions and holdings can now be
added, edited and deleted, each from the screen that shows it.

- **Mutations are pure and live in `logic/mutate.ts`.** Every function takes the
  domain data and returns new data plus a `Result` (`{ ok }` or `{ ok: false,
  error }`). They do no I/O and read no React state, so they are tested directly
  in `tests/mutate.test.mjs` without a renderer or a store.
- **`AppState` owns one `apply` helper.** It runs a mutation, and on success
  writes the result through `saveData` and updates state. Every editor goes
  through this, so no screen can save without persisting.
- **An account `balance` is a stored running total, not derived from its
  transactions.** Nothing recomputes it from the ledger. So editing or deleting
  a transaction must **reverse the old amount and then apply the new one** —
  `editTransaction` applies `new − old` to the account. Skipping the reversal, or
  recomputing the balance from transactions, silently drifts it away from the
  stored figure the user sees.
- **A budget `spent` is its own figure, not `spendByCat`.** The stored value and
  the computed spend do not agree (the seed's `spent` is a snapshot). Do not
  "fix" a budget by recomputing `spent` from transactions; it is a separate
  number the user owns.
- **Editors are modal sheets over the screen that opened them**, and navigation
  is a real back-stack (`state/nav.tsx`). Opening an editor pushes; saving or
  cancelling pops back to the exact screen underneath. An editor is reachable
  from more than one screen (a holding from Invest *and* from an account), so it
  must not assume where it came from.
- **A new wallet with no accounts still shows.** The wallet list renders every
  wallet and labels an empty one "No accounts yet" — filtering empty wallets out
  made a freshly created wallet vanish with no way back to add its first account.
- **Holdings show for an Investment account even when it is empty**, otherwise
  there is no entry point to add the first holding to a new investment account.
- **A transaction is locked to its account's currency.** A transaction stores no
  currency of its own; it borrows the one its account has. So the account picker
  in `TransactionEditor` offers only accounts in the currency already in play,
  and `editTransaction` refuses a move to another currency outright rather than
  reinterpret the amount. The rule is enforced in the mutation, not only the
  picker: a screen is not a guard. This is the same "ledgers are never mixed"
  rule the whole app is built on — money only crosses currencies through a
  deliberate conversion, and this app does not convert.
- **A currency ledger is a place you can act, not just read.** `CurrencyScreen`
  carries an "+ Add" on both the accounts and the transactions section, and its
  transaction rows open the editor. Otherwise a currency whose accounts are all
  reached through wallets has no way to add or edit anything from the screen
  that is dedicated to it. The currency travels through the route as a third
  part of the `new:` id (`new::NGN` = new, no parent, in NGN), which is how a
  pushed editor learns its ledger.
- **Top-level screens that start with a `Card` need their own top padding.**
  `SectionHead` and `Hero` bring a top margin; a bare `Card` does not, so a
  screen beginning with one (Reports) sat flush against the app bar. The
  `contentContainerStyle` carries `paddingTop: 12` there. Check the first child
  when adding a screen.
- **Deleting a category keeps its transactions.** A category is a label, not the
  money, so `deleteCategory` re-points every transaction that used it at a
  surviving category — its parent when it has one, otherwise the first remaining
  category — rather than refusing (which trapped the user) or dropping them
  (which lost history). The only refusal left is a subcategory still attached,
  a budget still pointing at it, or the last category while transactions use it.
  If you change this, the re-point must stay inside the mutation: a screen that
  "cleans up" transactions first is not a guard, and the rule must hold for any
  caller.
- **A wallet can be pinned to one currency** (`Wallet.currency`). A pinned wallet
  holds only that currency, so its total is an exact sum rather than a converted
  estimate. Enforced in the mutations, not the picker: `addAccount` and
  `updateAccount` refuse an off-currency account, and `updateWallet` refuses a
  pin while the wallet already holds another currency. The account editor follows
  the wallet into its pin so the common path never hits the refusal.
- **A transfer moves both legs at once.** `addTransfer`/`editTransfer`/
  `deleteTransfer` in `mutate.ts` adjust both account balances together, each in
  its own currency. A cross-currency transfer stores `fromAmount` and `toAmount`
  separately and records the achieved `rate` — the app never re-derives the
  arriving amount from the market rate, because what the bank delivered is the
  fact. `deleteAccount` removes any transfer with a leg in the account; half a
  transfer would move one balance without the other. `FinanceData.transfers` is
  optional so fixtures and stored blobs written before transfers still work.
- **Transfer is a chip beside Expense/Income, not a third top tab.** The `+`
  sheet's top row is two tabs (Transaction / Investment); the kind chips below
  are Expense / Income / Transfer. Picking Transfer switches the sheet into
  transfer mode in place (`AddSheet.tsx` `pickKind`). Leaving transfer mode via
  the Transaction tab resets the kind to Expense (`showTransaction`), so the top
  row and the chip row never disagree about what is selected.
- **Both transfer forms offer a wallet→account cascade.** `TransferForm`
  (`AddSheet.tsx`) and `TransferEditor` (`Editors.tsx`) both ask for the
  destination wallet first, then list only the accounts inside it, excluding the
  source. Picking a wallet follows it to its first usable account. This exists
  because an account name alone is ambiguous once several wallets hold accounts.
- **Verifying a sheet in the browser: use Playwright, not the browser tool.**
  The device-frame preview makes the raised `+` FAB unreliable to hit through
  the interactive browser tool. `playwright-core` is a devDependency; launch
  Chromium with `executablePath: '/usr/lib/chromium/chromium'` and `--no-sandbox`
  from `app/`, seed the `allfold.*` localStorage keys, click
  `getByLabel('Add transaction')`, then the `Transfer` chip.
  **The trap:** the "From" row and the "To account" row use identical chip
  labels, so `getByText('🟣 Starling')` matches both and `.first()` silently
  picks the wrong row — a test that looks like a balance bug when the app is
  correct. Anchor the click to the row by comparing `boundingBox().y` against
  the `From` / `To wallet` / `To account` label positions.
  Verified end to end 2026-11-06 (reads `allfold.data.v1`, `balanceMinor`):
  - same currency — £100 Monzo→Starling: Monzo −10000, Starling +10000 minor;
  - cross currency — 20 GBP → 23.97 EUR at the live rate, and overriding the
    arriving side to 20 EUR back-solved 16.69 GBP; saved Monzo −£16.69 and
    Wise +€20.00 with the achieved `rate` stored.

### Investments and market data (Phase 7–8, decided)
Jeremy's answers, 2026-11-06, to the four open questions:
1. **Provider:** the free/fast one with the shortest delay, accepting that a
   swappable adapter can be replaced later if it disappoints.
2. **Search:** full symbol lookup, not a fixed list.
3. **Pie:** one allocation pie covering stocks *and* ETFs together, and holdings
   may sit in different currencies inside it.
4. **Approach:** start with the established REST option; change it only if the
   data is not good enough.

Consequences to build to:
- **Trading 212 has no public portfolio API.** Holdings are entered by hand or
  imported; the app does not pretend to read the broker. A "pie" is therefore an
  allocation the user builds, which is exactly what the allocation donut already
  is — no broker link is needed for the pie feature.
- **The provider sits behind a seam**, like `logic/rates.ts`. Screens read a
  `Quote` the same way they read a `Rate`; the fetch and the fallback live in one
  module, so swapping providers touches one file. `Holding.price` stays the
  in-memory figure and stands in when a quote is missing, exactly as
  `Holding.avg` does for cost.
- **A holding already carries its own `currency`** (`types.ts`), so a
  multi-currency pie needs no schema change: convert each slice to the display
  currency with the rates already in `data.rates`.
- **CORS is not the wall it looked like for Twelve Data.** The earlier note that
  every stock feed lacks CORS was wrong for this one: `api.twelvedata.com` sends
  `access-control-allow-origin: *`, so the browser calls it directly and no proxy
  is needed (verified 2026-11-06, `curl -D -` on `/quote?symbol=AAPL`). Yahoo
  still has no CORS header, and that remains the case for FX. Keep the provider
  behind the seam so a swap to a CORS-less feed only means adding a proxy in one
  module.
- **Never say "live" unless it is.** Twelve Data's free tier is delayed; the UI
  must label the freshness the way the FX line already does. This is the
  documented expectation bug: Jeremy was told FX was real-time when it was daily.
- **"Live" is a per-holding fact, not a setting.** A feed can be on and still have
  no quote for a symbol (small LSE listings especially). The demo key prices
  roughly one holding in eleven. So do not branch the copy on `quotesEnabled`
  alone: `InvestScreen` counts `holdingPrice(data, h).live` and says "N of M
  holdings priced live", and `HoldingScreen` has a third state — "Your price — no
  quote for this symbol" — between live and feed-off. Saying "live feed not
  connected" while the feed is connected and working is a lie the user catches.
- **An instrument's identity is symbol + exchange, not symbol.** `VOD` is Vodafone
  on LSE (GBP) and Vodacom on JSE (ZAC); the provider returns both, plus the same
  symbol on NASDAQ, IEX, XETR and more. Key search results and the current pick on
  `${symbol}:${exchange}` and hold the whole `Instrument`. Keying on `symbol`
  alone silently swaps one company for another, and the currency with it.
  Known limit, deliberate for now: `Holding` does not store the exchange, so quote
  lookup is still symbol-keyed. Two holdings of the same symbol on different
  exchanges would share one quote. Threading `exchange` through `Holding`, the
  mutation layer and `Quotes` is the fix if that ever matters.

### Categories: add is top-level, tap to go deeper (done)

The rule Jeremy set: **"Add category" always makes a main category; to make a
subcategory you tap the category first and add it there.** That is the whole
flow, and it replaced the old one (a Parent picker on every add, plus inline
"+ Sub"/"✕" buttons on the list).

- `CategoryEditor` lives in `app/src/screens/CategoryEditor.tsx` (it outgrew
  `Editors.tsx`, which still holds the account/wallet/transaction/holding
  editors).
- **Add category** (no id, no parent): Name, Icon, Colour only — no Parent
  field. The sheet the user opened by tapping "Add category" cannot be used to
  bury the thing they just made.
- **Edit category** (an id): the same sheet adds a **Subcategories** section
  listing the children, each tappable to edit/delete, with **Add subcategory**.
  The Move field ("Parent") appears here only, and only on a main category with
  no children — it exists to undo a mistake, not as part of the normal path.
- **Add subcategory** (`new:<parentId>` route): Name/Icon/Colour, parent fixed
  and named in the subtitle. No Parent field — one level deep means a
  subcategory can have no children, so there is nothing to pick.
- The Categories list is now tap-through only: a row opens the editor. No inline
  delete; deleting happens on the sheet, behind its own confirm step.

**Duplicate names are refused, among siblings.** `addCategory`/`updateCategory`
reject a name that already exists under the same parent (case- and
space-insensitive, via `sameName`). Two "Coffee" under two *different* parents is
allowed — that is a real distinction — but two at the same level is the same
thing twice. Renaming or moving is checked against the *destination* siblings,
and a category is excluded from clashing with itself (saving an unchanged form
must not error). Message names the parent when there is one:
`"Coffee" already exists under Food & Dining.`

### Icons: a dropdown, not a chip row (done)

`EmojiField` (a fixed row of ~12 tiles plus a free-text box) is replaced by
`IconPicker` in `app/src/ui/forms.tsx`. It is a dropdown that expands **in
place** — the sheet is already a modal, and a modal-on-modal is fiddly on a
phone — with:

- a **search box** (matches the icon's keywords, or a group name),
- **one tab per group**, the first being **Suggested** (the per-editor
  shortlist: `ACCOUNT_ICONS` / `WALLET_ICONS` / `CATEGORY_ICONS`),
- the group's icon grid, and a free-text box for any emoji not in the set.

The catalogue is `app/src/data/icons.ts`: `ICON_GROUPS` (13 groups, ~180 icons),
`ICON_WORDS` (the words each emoji means — an emoji carries no text, so without
this "coffee" would find nothing), `searchIcons`, and `ALL_ICONS` (flattened and
de-duplicated). An icon **may sit in two tabs on purpose** (📈 is in Work *and*
Invest); a search still shows it once because `ALL_ICONS` is a `Set`. Icons are
tintable text glyphs, not files — no bundle cost, no download.

### Logo and icons
The mark is hand-built vector art, not AI. `design/logo/src/make_logo.py` emits
plain SVG from coordinate geometry — the SVG is the source of truth and the PNGs
are rasterised from it, so a colour or angle change is one edit and a re-render.
Three concepts exist (ribbon, origami, note); **ribbon is chosen and ships**.
- Regenerate: `python3 design/logo/src/make_logo.py` -> `design/logo/out/*.svg`.
- Rasterise with headless Chromium (`omitBackground: true` for transparency),
  run from `app/` so `playwright-core` resolves.
- `assets/icon.png` is full-bleed and square on purpose: the OS applies its own
  rounded mask, so a pre-rounded icon gets double-masked on iOS.
- `assets/adaptive-icon.png` is Android's transparent foreground; the mark is
  smaller there because Android crops the outer third. Background is in `app.json`.
- Brand blue is `#2f6bff` (light) / `#5b8cff` (dark) — see `src/ui/theme.ts`.
- AI image models were tried and rejected for this: the free tier exposes one
  small model, ignores styling instructions, gives a near-white rather than
  transparent background, and is rate-limited to one image per 45 seconds.
  Use them for mood art, never for a mark.

### Things that will bite
- **Rate direction.** The feed quotes *units per GBP*; the app stores *GBP per unit*.
  Invert once, on ingest. A double inversion gives a plausible-looking wrong number
  (~£1,285 instead of ~£706 for $950), so it is tested explicitly.
- **Decimals are per currency.** 32 currencies use none (JPY, KRW, VND). `fmt` reads
  the count from ICU data; a fixed 2 renders "¥52,000.00", which is wrong.
- **Hermes lacks Intl.DisplayNames.** Never resolve currency names at runtime on
  device. The generated table exists for this reason.
- **Symbol spacing.** Glyph symbols sit tight ("$950.00"); letter-like symbols need a
  space ("KWD 52,000.500"). `symbolSeparator` decides; do not pad-and-trim.
- **`unused: undefined` is not the same as an absent key.** `deepStrictEqual` fails on
  it, and so does a byte-for-byte round-trip. `toStored`/`fromStored` omit the field
  rather than write `undefined`.
- **A transaction with no account is dropped.** It has no currency, so it cannot be a
  minor unit of anything, and guessing one is a silently wrong figure.
- **Playwright is `playwright-core`**, not `playwright`. Launch with
  `executablePath: '/usr/bin/chromium'` and `--no-sandbox`. Run scripts from `app/`,
  or Node will not resolve the package.
- A rate that fails to refresh keeps its old timestamp and is labelled stale. Do not
  present a stale rate as live.
- **The rate TTL must outlast the feed.** `RATES_TTL_MS` is 26 hours, not an hour,
  because the feed publishes once a day. At one hour a perfectly current rate was
  flagged stale within the hour, so the rate line sat on its warning colour almost
  permanently and the app looked broken. There is a regression test.
- **Figures blur exactly once.** `Figure` (and `AmountText`, which wraps it) blurs
  its own text. `Row` must not wrap its `amount` slot in `MaybeHidden` again — a
  doubled blur layer made a row's figure darker than a hero's.
- **Hide-figures blur: `filter`, not `BlurView`.** `Figure` applies CSS
  `filter: blur(9px)` to its `Text`; `MaybeHidden` does the same to the charts
  (11px). `expo-blur`'s `BlurView` was tried first and removed: it is a
  backdrop-filter, so it blurs a **rectangle** of whatever is behind it, giving a
  hard-edged grey box. `filter` blurs the glyphs, which is what the prototype's
  `.blurme` does and why its blur looks text-shaped. The blur must go on the
  `Text` itself, never on a wrapping `View`: a `View` inside `<Text>` is invalid
  on native, and `Figure` is used inline inside `<Text>` in `HoldingScreen`.
  RN supports the `filter` style on iOS and Android since 0.76, so this hides
  figures on a device too rather than failing open (web preview is the only place
  it can be checked here).
- **Every figure must be a `Figure` or inside `MaybeHidden`.** A new money string
  added as plain text silently escapes the privacy blur. Charts count: the donut
  ring, the trend bars/lines and any in-chart axis labels are figures too. When
  adding a figure, blur it at the same time; the audit is `Figure`-wrapping the
  value, not eyeballing the screen.
- **Chips that show an amount need `labelNode`.** `Chip` takes `label` for the
  accessibility name and an optional `labelNode` for what is drawn, so a
  figure-bearing chip can pass a `Figure`. Pass both; they must not drift.
- **`adjustsFontSizeToFit` does nothing on the web build.** Do not rely on it to fit
  a long figure; size the text instead. The donut centre does this via
  `donutFigureSize` in `logic/money.ts`, which is pure and tested. A `maxWidth` cap
  with `overflow: hidden` clips the figure and reads as off-centre.
- **Onboarding is three pages, and page 1 advances on tap.** Page 1 picks the
  primary currency (alphabetical, searchable grid); page 2 multi-selects the other
  ledgers; page 3 asks about shortening amounts. Do not put a "Continue" button
  *below* page 1's grid: with 166 tiles it sits far below the fold, so the user
  picks a currency and then has to scroll to act on it. The tap is the answer —
  it advances straight away. Page 2 is multi-select so it cannot auto-advance;
  its Continue button is pinned outside the ScrollView instead.
- **`completeOnboarding` replaces the active currencies.** It takes the extras
  chosen on page 2 and sets them as the whole list (plus the primary), rather than
  adding to the demo defaults. Otherwise the user picks two currencies and the app
  still opens on GBP/USD/EUR/NGN/JPY.
- **`figure()` reads a module-level `defaultShortNumbers`** set by AppState, so the
  setting applies app-wide without threading it through ~50 call sites. An explicit
  argument still wins; a too-narrow `room` still forces shortening. This is a
  deliberate exception to the "no ambient state" rule in `logic/money.ts`.
- **It is set during render, not in an effect.** An effect runs after the first
  paint, so finishing onboarding with "Short" chosen painted the Wallets hero once
  as "£31,435.95" and only corrected on the next unrelated re-render. Anything that
  must hold for the *first* paint of the screen that changed cannot be an effect.
- **Reports' currency list is the user's currencies, not just the ones with
  transactions.** `currenciesPresent()` reads transactions, so a currency added in
  Settings but not yet used had no chip and could not be reported on. Union it with
  `activeCurrencies`.
- **The add sheet needs `flexShrink: 1` on its ScrollView.** The sheet is capped at
  86% height, but React Native children default to `flexShrink: 0` (unlike the
  web), so a taller form overran the cap instead of scrolling and the lower fields
  were unreachable.
- **The focus ring is removed once, in `ui/Text.tsx`.** `TextInput` appends
  `outlineStyle: 'none'`, so no search bar draws the browser's blue ring. It is a
  web-only property and a no-op on native, hence the `as never` cast.
- **The add button floats above the bar, not inside it.** It is a 64px circle
  pinned to `bottom: metric.tabbar, right: 18`, so its underside sits exactly on
  the bar's top edge and it overlaps nothing. This replaced the old design where
  the button straddled the bar inside a painted notch and the two adjacent tabs
  needed 64px gutters to clear it. Those gutters are gone, and so is the notch:
  floating it clear means no tab can ever be covered, at any button size, so
  there is nothing to re-measure. Do not reintroduce a notch or a tab gutter.
- **The tab-bar lab is linked from Settings.** It lived only at `?lab=tabbar`,
  which nobody would guess, so both variants were built and then never seen. There
  is a temporary "Dev · compare the two tab-bar layouts" link at the foot of
  Settings; delete it and `ui/TabBarLab.tsx` once a variant is chosen.
- **Font inheritance.** React Native has no font inheritance; the prototype sets
  Satoshi once on `body` and everything inherits. In RN, text with no explicit
  `fontFamily` falls back to the system face — which rendered half the app in
  Times New Roman. Always import `Text`/`TextInput` from `src/ui/Text.tsx`, never
  from `react-native`. It merges `{ fontFamily: Satoshi }` under the caller's
  style, so a weight override still works. `defaultProps` does **not** fix this:
  a default is only used when the prop is absent, so any caller passing `style`
  drops the font.
- **The hide-figures blur must not cover the app bar.** The overlay swallows taps,
  and the eye that turns hiding off lives in the bar — blur the bar and figures
  can never be shown again. `Screen` in `ui/shell.tsx` renders the bar outside the
  blur for this reason. Do not move the bar inside.

### FX is not real-time, and cannot be from the browser alone
Measured, repeatedly:
- `open.er-api.com` (the current feed) — CORS `*`, but **daily**: one update per
  day, ~20h old in practice. It is a reference rate.
- `fawazahmed` on jsdelivr — CORS `*`, also **daily** (a `date` field, no time).
- `frankfurter` (ECB) — no CORS, and daily.
- **Yahoo FX** (`query1.finance.yahoo.com/v8/finance/chart/GBPUSD=X`) — genuinely
  **intraday (~1 min old)**, but **no CORS header**, and rate-limits with 429.
- Public CORS proxies (allorigins, corsproxy.io, codetabs) were tried: 403, 502 and
  timeouts. Not dependable.

So genuine intraday FX needs a server-side proxy that we control. Options, in order
of preference: a Cloudflare Worker (free tier) proxying Yahoo; a Vercel/Netlify
function; or a paid keyed provider. Until then the UI must say "reference rates,
updated once a day" — **never** "live". Jeremy expected real-time and was told it
was live; that expectation is the bug to avoid repeating.

**Deferred (Jeremy, 2026-11-06): the wording pass is batched with the live feed.**
The transfer forms currently say "From the live rate: …" (`AddSheet.tsx`
`TransferForm` and `Editors.tsx` `TransferEditor`), which breaks the rule above.
Do **not** fix these piecemeal — Jeremy asked for the wording to change when the
live feed and live stock feeds are implemented, so the phrasing lands in one pass
across FX and quotes together. Tracked as the open item for that phase.

### The add-currency picker must stay open while adding (fixed 2026-11-06)

`CurrencyScreen`'s picker had a single `onPress` that called `addCurrency(c)` and
then `nav.back()` for **both** modes. In add mode that meant one tap added one
currency and closed the screen — so a user adding several tapped the second one
onto whatever screen was behind it, and only the first survived a reload. This
was reported as "adding currencies shows them, then after reloading the rest
disappear leaving one".

The two modes need different behaviour and now say so: `primary` sets and leaves
(add one thing, done), `add` adds and **stays**, showing "added" on the row in
place. The app bar's back button is the way out. If you ever unify these again,
keep the asymmetry — it is the whole bug.

### "Estimated total" is a converted estimate, not a balance

The Wallets "Combined view → Estimated total" row shows `netWorth()`, which is
every non-investment account **converted into the display currency** and then the
portfolio added on top. It is deliberately not one of the ledger figures and it
changes with the primary currency, so it looks like a large odd number
(`$49,044.18` for the demo data with a USD primary). That is the number to
explain when someone asks "where is this figure coming from" — it is not a bug,
it is the sum of the demo seed converted. Two consequences worth remembering:

- the demo data ships 13 accounts across GBP/USD/EUR/NGN/JPY and 10 holdings, so
  the estimate is five figures whatever the primary is;
- `netWorth` excludes accounts whose `walletId` starts with `w_invest`, because
  their balance would otherwise be counted once as the account and again as the
  holdings inside it. The `startsWith` test is fragile — it depends on the seed
  wallet id — so if the investment wallet is ever renamed, fix that filter to use
  the wallet's `investment` flag instead.

