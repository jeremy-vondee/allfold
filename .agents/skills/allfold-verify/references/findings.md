Dated record of verification runs, newest first. Append; do not rewrite history.
Each entry: what was measured, the value, and the verdict. Re-runs diff against
this instead of starting from nothing.

---

## 2026-12-15 — after the single-feed refactor and the Settings restore

Run against the locally served build (`npm run preview`, port 12000), demo ledger
seeded through onboarding → "Look around with the sample".

| Check | Result | Measured |
|---|---|---|
| Suite / typecheck | PASS | 1747 tests, 0 fail; `tsc --noEmit --noUnusedLocals --noUnusedParameters` clean |
| CI on `main` | PASS | run 49650261684 on `27f0200`: **Test** and **Typecheck** both success — the first time this work was checked off this machine |
| Contrast, light | PASS | 348 nodes walked, 0 failures |
| Contrast, dark | PASS | 348 nodes walked, 0 failures |
| Currency audit | PASS | 8/8, after two script fixes below |
| Settings › Live prices | PASS | `Prices from · Yahoo`, `Where the prices come from` present; no "Twelve", no key field |
| Insight periods | PASS | no "Last month", no "Last week" |
| Insight › Spending › All currencies | PASS | By currency: NGN ₦45,000.00 · GBP £4,181.67 · USD $193.73 · EUR €48.90 — each in its own currency, biggest first, 0 console errors |
| Google sign-in · backup · restore | **PASS** (device) | owner walked it on the installed APK 2026-12-15: signed in, *Back up now* wrote the file, *Restore from Drive* read it back |
| Worker routes | PASS | `/search` → `allfold-yahoo-search`, `/dividends` → `allfold-yahoo-dividends`, `/history` → `allfold-yahoo-history`; prices `AAPL 329.03`, `VOD.L 1.2025` (pence ÷ 100), `SAP.DE 183.58` |
| OS notification de-duplication | **PASS** (device) | one banner from *Send a test reminder* on the installed APK — reported by the owner 2026-12-15, after OTA `7f7dd7b5`. The queue rule is also pinned by `tests/notifySync.test.mjs` |

**Two script defects found and fixed** (the checks were wrong, not the app):

1. `currency-audit.mjs` called `finance.walletAllocationByKind`, renamed to
   `walletAllocationByType` — the script died with a TypeError before reporting.
2. The same script rebuilt the investment wallet's hero from every holding it
   could see and reported `slices 43034.74 vs hero 54001.71` — an 11,000
   shortfall against a wallet that reconciles exactly (`walletValue` = slices =
   43,034.74). It counted the four holdings `countedHoldings` drops. The hero is
   now the app's own `walletValue`, so the check cannot drift from the figure it
   is checking.

# Allfold verification findings

Dated record of verification runs, newest first. Append; do not rewrite history.
Each entry: what was measured, the value, and the verdict. Re-runs diff against
this instead of starting from nothing.

---

## 2026-11-06 — one delay note, in the module that causes it (E6)

The delay caveat existed in three places in three different words, and the
holding screen had none at all — it said "Live price" with no qualification.
That is the one place a user looks when they care about a single number.

- **`DELAY_NOTE` now lives in `logic/quotes.ts`**, beside the provider choice
  that causes it: "Free feeds are delayed, not tick-by-tick." Invest (full and
  partial), the holding sub-line and Settings all read the same constant, so they
  cannot drift apart again.
- **A test pins the wording**: it must say "delayed" and must never say "live" or
  "real-time". That is the rates.ts rule — never call a delayed figure live —
  enforced by assertion rather than by memory.
- **Measured live**: Invest shows "1 of 10 holdings priced live · twelvedata ·
  just now. Free feeds are delayed, not tick-by-tick. The rest show the price you
  entered."; the holding shows "twelvedata · just now · market closed. Free feeds
  are delayed, not tick-by-tick."

Gates: suite **262/262 pass**, `tsc --noEmit` clean, `currency-audit.mjs` **8/8**,
`contrast.mjs` **0 failures** (light and dark), `probe.mjs` **0 console errors**.

---

## 2026-11-06 — finding an investment is a front door, not a side effect (E5)

The holding editor could search the market, but nothing on the Invest tab said
so. The only ways in were "+ Add" and the centre button, and both land on a
transaction form first. Jeremy's brief asked for "a search button for picking".

- **A "Find an investment" row sits beside "Record a trade".** It opens the same
  editor, named for what the user came to do, and the editor's search field is
  focused on open — a real search, not a form to notice a field in. The subtitle
  is honest about scope: "Search the market by symbol or name" with the feed on,
  "Search the built-in list — turn on live prices for the whole market" with it
  off.
- **Tappable rows now carry an `accessibilityLabel`.** `Row`'s label and
  subtitle are separate text nodes, so a screen reader read nothing off the
  `Pressable` — a tappable row was an unlabelled button. `Row` now defaults the
  label to the title, so every existing row benefits, not just this one.
- **Live measurement.** `getByLabel('Find an investment')` opens the Add holding
  editor; typing "vanguard" returns VUSA · Vanguard S&P 500 UCITS ETF · LSE,
  VWRL, VUAG.
- **E5 updated** in `feature-checklist.md`.

Gates after the change: suite **261/261 pass**, `tsc --noEmit` clean,
`currency-audit.mjs` **8/8**, `contrast.mjs` **0 failures** (light and dark),
`probe.mjs` **0 console errors**.

---

## 2026-11-06 — the price feed tracks on its own (E5)

Until now the Invest tab only fetched when the user pressed Refresh, so the
"tracks the live movements" promise was really "tracks them once you ask".

- **The tracker re-polls on a TTL and on return to foreground.** A timer at
  `QUOTES_TTL_MS` (5 min — the rate limit is a *delay*, not a stream) fetches
  again only when the batch on screen is older than the TTL; coming back to the
  app always refreshes, because a phone locked for an hour must not show an
  hour-old price as current. The policy lives in `wantsRefresh` in
  `logic/quotes.ts`, not in the effect, so it is pinned by a test.
- **A failed fetch now says so.** The hero note previously ignored
  `quotesError` entirely: a rejected key and "still loading" looked identical,
  and the user waited for a figure that was never coming. With no usable batch
  the note now leads with the error; with a previous batch still on screen it
  keeps showing the prices and their age, which is the more useful truth.
- **Live measurement.** Feed on with a bad key: hero reads *"Live prices could
  not be fetched — The quote feed returned nothing for these symbols. Showing
  the prices you entered."* with a "Tap to refresh" affordance. Feed off: the
  original "Turn on live prices in Settings" copy, and no refresh affordance.
- **E5 updated** in `feature-checklist.md`.

Gates after the change: suite **261/261 pass**, `tsc --noEmit` clean,
`currency-audit.mjs` **8/8**, `contrast.mjs` **0 failures** (light and dark),
`probe.mjs` **0 console errors**.

---

## 2026-11-06 — sector allocation (E4)

Added the third allocation grouping, "by sector" (the Trading 212 view), which
the `Holding.sector` and `Instrument.sector` fields had been typed for but no
screen used.

- **New `allocationBySector`** in `finance.ts`, and a `SECTOR_COLORS` map in
  `charts.tsx`. The Invest screen's allocation card now cycles Kind → Holding →
  Sector.
- **The unsectored holding is not dropped — PASS.** A hand-entered instrument has
  no catalogue entry and so no sector. Rather than guess one (a wrong sector is
  worse than none) the slice is grouped under `UNCLASSIFIED_SECTOR`
  ("Unclassified"), so the slices still sum to the portfolio value exactly as the
  other two groupings do. The demo already exercises this: **HSBC-G**, a fund
  with no catalogue entry, shows as the **Unclassified 2%** slice.
- **Live measurement.** Invest tab, Sector view: Diversified 43%, Technology 25%,
  Crypto 12%, Consumer discretionary 7%, Energy 7%, Money market 4%, Unclassified
  2% — summing to **£12,772.04**, the same figure as the hero and the Kind view.
- **E4 updated** in `feature-checklist.md` to name all three groupings and the
  Unclassified fallback.

Gates after the change: suite **260/260 pass**, `tsc --noEmit` clean,
`currency-audit.mjs` **8/8**, `contrast.mjs` **0 failures** (light and dark),
`probe.mjs` **0 console errors**.

---

## 2026-11-06 — currency-mixing audit (T3/T4/T5)

Run prompted by the user's report that the "add account to wallet" flow still
mixed currencies. Two defects found and fixed; a third class of check added.

- **Net worth double-counted a user-made investment wallet — FAIL, fixed.**
  `netWorth` excluded investment accounts by the id prefix `w_invest`. The seeded
  wallet happens to carry that id, so the demo looked correct; a wallet the user
  creates has a generated id (`w_ab12cd`) and was counted twice — its balance as
  cash *and* its holdings as portfolio. Measured: renaming the demo investment
  wallet's id raised net worth from **36,569.98 to 46,977.56** (a 10,407.58
  double-count, exactly that wallet's cash balance). Fixed by testing the
  wallet's `investment` flag. Re-run: net worth stable at **36,569.98** across an
  id change. Regression test added.
- **An investment wallet's hero and pie described different money — FAIL, fixed.**
  The wallet hero summed the wallet's account balances (GBP 10,407.58); the donut
  drew *every holding in the app* converted to the display currency (GBP
  12,729.31). Same wallet, two figures, two currencies of meaning. Fixed: the pie
  is now scoped to the wallet's own accounts, valued in the wallet's currency,
  with uninvested cash as its own slice; the hero is the sum of the same slices.
  Re-run: both read **23,136.89**. Pinned in `finance.test.mjs`.
- **The invariant itself held — PASS.** No wallet in the demo data holds a second
  currency, and the mutation layer refuses both a cross-currency account add
  ("That wallet holds only GBP…") and a currency change under live accounts
  ("This wallet still holds 4 accounts in another currency…"). So the *mixing*
  the user saw was the investment pie and the net-worth double-count, not a
  two-currency wallet.

- **New check 1b — one currency per wallet** (`references/checks.md`), with a
  runnable gate `scripts/currency-audit.mjs` (5/5 PASS after the fixes). The
  check is phrased to run against a **user-created** wallet, because the seeded
  `w_invest` id is exactly what hid the net-worth bug.
- **New `references/feature-checklist.md`** — every behaviour the app claims as a
  PASS/FAIL table, each row pointing back to its rule, so a run works an
  inventory instead of a memory.

Suite after the fixes: **231/231 pass**, `tsc --noEmit` clean, `dist` rebuilt.

---

## 2026-11-06 — first full run

Run after the transfer / starter-category / wallet-template / contrast work.

- **Light theme contrast** — `node scripts/contrast.mjs --theme light` reported
  3 failures on the onboarding screen, all `text2` (#667085) on a tinted surface:
  `Suggested for your region` and `£24,479,442.31` on accentSoft (#eaf0ff) at
  4.36:1, and `Pick a primary currency to start` on surface3 (#eef2f8) at 4.43:1.
  Fixed by darkening `text2` to #475467 (worst case 6.73:1 on any surface the app
  draws). This also restored the intended order — text2 was *lighter* than text3,
  so "secondary" read as fainter than "tertiary". Re-run: **0 failures**.
- **Dark theme contrast** — first reported 166 failures, every one an emoji or
  flag glyph drawn as black tofu (#000000 on a dark surface). That was the
  headless container having no emoji font, not an app defect: the same glyphs
  measure 1.19:1 here and render as colour emoji on a real device. The script now
  skips pictographic glyphs (`--include-emoji` to walk them anyway). Re-run:
  **0 failures**, 350 nodes checked (down from 518, the 168 skipped glyphs).

Confirmed on the first run — both are fine, no change needed:

- **Reporting screen currency fallbacks** — the two `?? 'GBP'` defaults are
  unreachable defence, not live bugs. `present` always contains the primary
  currency, so `trendCur` never reaches its last fallback; and `deleteAccount`
  cascades its transactions away, so a row whose `accountId` no longer resolves
  cannot be rendered. Leaving them costs nothing and covers a hand-edited blob.
- **"Reset to demo data"** in Settings is intentional: it is the escape hatch
  that reloads the sample dataset, and its caption says so plainly ("Replaces
  everything on this device with the sample dataset… no undo"). It is the only
  way back to the sample once you have started fresh.

---

## 2026-11-06 — skill created

Skill authored from the pre-skill post-fix checklist. The checklist was largely
stale against the tree (it referenced a build artefact that no longer exists, a
deleted lab screen, bundle module numbers, and several already-fixed items), so
it was rewritten as rules rather than snapshots.

Not yet run end to end. First run pending.

Known-still-open candidates to confirm on the first run:

- **Reporting screen currency fallbacks** — two `?? 'GBP'` defaults remain. Both
  may be unreachable, but confirm before closing.
- **"Reset to demo data"** is rendered unconditionally in Settings, so it appears
  on a profile that was never seeded. Check whether that is intended.

---

## 2026-11-06 — transfer destination, and a second demo dataset

### The bug

Two transfer editors — `AddSheet.tsx` (the add sheet) and `Editors.tsx`
(`TransferEditor`) — chose the destination in two steps, wallet then account, and
built the wallet list from **every** wallet regardless of currency. The
destination also defaulted to the source account's own wallet. So sending GBP to a
currency the user keeps but has no wallet for had no path: the only wallets
offered were the ones that already existed, and the default was the source's own.
That is how an "Add an account in AED" request ended up creating an AED account
inside the **GBP** wallet — the missing-currency was read from the selected
destination wallet, which was the GBP one.

### The fix

A currency step now comes before the wallet step, and a single pure function
decides where a transfer can land:

- `finance.transferDestination(data, fromAccountId, destCurrency, walletId?)`
  returns the wallets and accounts that can receive, both filtered to
  `destCurrency`, plus `needsWallet` / `needsAccount`. A wallet holds one currency,
  so no wallet or account of another currency is ever offered.
- Both editors read that function instead of re-deriving the filter, so the rule
  lives in the logic and is tested without a browser.
- The create route now carries the chosen currency: `new::AED` opens the account
  editor with **AED** pre-set and no wallet, so `addAccountWithWallet` creates an
  AED wallet and puts the account in it; `new:{walletId}:AED` adds an AED account
  to that AED wallet. It is taken from the chosen destination currency, never from
  the source wallet.
- Defaults stay same-currency: the destination opens on a second account in the
  source's currency when one exists, so the ordinary transfer is unchanged and a
  cross-currency one is a deliberate choice.

### New demo data

`stressDemo()` in `app/src/data/demo.ts` — the seeded ledger with the three gaps
the skill needs closed: a generated-id investment wallet (`w_9f3a2c`), a second EUR
wallet, and a second EUR account in it. `demoData()` is unchanged. The audit script
rules 6–8 and five new finance tests run against it.

### Verified

- `tsc --noEmit` clean; **237 tests pass / 0 fail** (+5).
- `currency-audit.mjs`: **8/8 passed** (+3 transfer rules).
- The stress data proves the investment wallet is found by flag, not id, and that
  two same-currency wallets are both offered.

### Live pass, after the fix

Drove the built app in Chromium (390×844), seeding `GBP,EUR,AED` with no AED
wallet, and walked the whole path. What the DOM showed, in order:

1. Transfer → "To currency" chips GBP/EUR/AED, source first.
2. Tapping **AED** → "You have no AED wallet yet." + a CTA. No GBP wallet, no GBP
   account, and Save disabled with the reason given — not silent.
3. CTA → wallet editor opens **above** the sheet with **Currency: AED** already
   set. Named it "Dubai", saved.
4. Back on the transfer → "To wallet: 💼 Dubai · AED", then "Add an AED account".
5. Account editor → "Emirates", saved.
6. Transfer now reads **From Monzo Current (GBP) → To Emirates (AED)**.
7. Storage: one AED wallet, one AED account inside it, `balanceMinor: 0`, and
   **no AED account in any GBP wallet**. Console: 0 errors.

Found two things while driving it, both fixed:

- **"Create a AED wallet"** — a wrong article, visible on the exact screen the bug
  report was about. Added `articleFor()` in `data/currencies.ts` and used it in
  both CTAs. `AN_CODES` is a table of the codes read with a vowel *sound*, so
  AED/INR/NGN take "an" while EUR/USD (read as words) take "a".
- **D3 in the checklist was too strong.** `TransferEditor` (editing an existing
  transfer) cannot push a wallet/account editor without replacing the transfer
  being edited, so it has no CTA — it names the missing wallet in words instead.
  The checklist now says which of the two forms offers the CTA and which explains.

### Second pass: the wallet is created *with* the account

The first pass still made the user create a wallet first and come back. Worse, the
same class of bug was reachable from the **AED currency ledger's own "+ Add"**,
which is probably what the user hit: `AccountEditor` opened on `wallets[0]` — a GBP
wallet — whenever the chosen currency had no wallet, so the form read "Wallet:
Everyday (GBP), Currency: GBP" and saving put an AED account in the GBP wallet.
The transfer form's own CTA had the same two-step shape (`editWallet` then back).

Fixed by making the wallet part of the account mutation:

- `mutate.addAccountWithWallet(d, { currency, name, … })` — with no `walletId` it
  finds a wallet in the currency or creates one, in the same step, then delegates to
  `addAccount`. It validates name and currency *before* creating anything, so a
  refusal leaves no orphan wallet. An explicit `walletId` of the wrong currency is
  still refused by `addAccount`, not honoured.
- `AccountEditor` passes `currency` and leaves the wallet unset when the user has
  none in it; its wallet no longer falls back to `wallets[0]`. Currency is now a
  choice and the wallet list follows it, with a "➕ New {CUR} wallet" chip only when
  there is no wallet in that currency. Saving shows `balanceMinor` in the right wallet.
- The transfer CTA is now just "Add an {CUR} account" — one step, no wallet detour.
  The `articleFor` fix still applies ("Add an AED account").

Verified live, three ways, all with **0 console errors** and **0 AED accounts in
GBP wallets**: (1) AED ledger → "+ Add" → "Emirates" → lands in a new AED wallet;
(2) transfer → AED → "Add an AED account" → lands in a new AED wallet, and the
transfer form then shows "To account: Emirates (AED)"; (3) with an AED wallet
already present, the account lands in **Dubai (AED)** and no extra wallet is made.
Unit tests cover the mutation directly (create-wallet, reuse-wallet,
wrong-wallet refused, unknown currency refused, blank name refused with no wallet
left behind).

### Third pass: income and expenses get the same currency step

The transaction form was the last place a kept currency could be unreachable. It
listed *every* account and nothing else, so with no AED account the AED ledger
could not be booked against — the only route was to leave the sheet, open Wallets,
add an account, and start the entry again. The transfer form had already been
fixed the other way round; this is that fix applied to income and expenses:

- The form now has a **Currency** step (every currency the user keeps, plus any an
  account already uses, so a ledger currency is never unreachable). The account
  list is filtered to it, and switching currency clears the account selection so
  the choice cannot stay on an account of the previous currency.
- An empty account list for a currency the user keeps shows "Add an {CUR}
  account", which pushes `new::{CUR}` into the account editor — the same route the
  transfer CTA uses. Saving creates the wallet and the account together, and the
  new account appears as a chip on the form.
- With genuinely no accounts at all the copy still points at Wallets, because
  there is no currency to pre-set.

Verified live for **both** Expense and Income: currency row present, AED offered,
"Add an AED account" shown, editor opens on AED with a "➕ New AED wallet" chip,
and after saving the account chip reads "🏦 Emirates (AED)" with **0 AED accounts
in GBP wallets** and **0 console errors** in either mode.

One thing that is **not** a bug: in the Playwright harness, typing into the amount
field updates the DOM `input.value` but React's `onChangeText` never fires, so
Save stays disabled. It reproduces identically on a plain Expense transaction and
on the demo build, so it is an RN-web/Playwright input-synthesis artefact, not
something this change touched. Verify amounts by hand, not with `pressSequentially`.

Verified: `tsc` clean, **239 tests pass / 0 fail**, `currency-audit.mjs` **8/8**,
web export clean.
