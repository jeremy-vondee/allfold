# Allfold verification checks

Pass/fail definitions for every check. Each is phrased as a **rule** that holds
across redesigns, not as a snapshot of one build. Where a check must name
something (a storage key, a route), it names it once and says where to find it
if it moves.

Report each as PASS / FAIL / UNVERIFIED.

---

## 1. Currency labelling — correctness gate

The failure mode: a figure is converted into the display currency but labelled
with the row's own currency symbol, so the symbol and the number disagree.

Checks:

- **Read symbol and magnitude together.** For each row, the symbol must match the
  currency the number is actually in. FAIL if a non-primary row shows a
  primary-scale number under its own symbol.
- **Onboard with a non-GBP primary** and open the reporting screen. Forecast
  totals ("upcoming", "projected balance") must be labelled in that currency.
  FAIL if they fall back to a hardcoded currency — grep the reporting screen for
  a string-literal currency fallback as a fast signal, then confirm in the DOM.
- **Mixed currency with the filter on "All currencies":** decide whether the
  screen shows one combined total. Combining across currencies while the copy
  claims nothing is added across currencies is a FAIL even if every symbol is
  individually correct.
- **The Wallets "Combined view" reconciles.** Each per-currency row must show
  that currency's cash *plus* the investments held in it (`LedgerTotals.value`),
  and every currency an account sits in must appear. Convert each row into the
  display currency and sum: the total must equal the "Estimated total"
  (`netWorth`). FAIL if the rows show cash alone — they then fall short by the
  whole portfolio, which is what a cash-only GBP row (£21,479) did against a
  £46,856 estimate.

## 1b. One currency per wallet — correctness gate

The organising rule: **each currency is its own ledger, and a wallet holds exactly
one currency.** A wallet's total is an exact sum in its own currency, never a
conversion. This check exists because the rule was repeatedly broken by code that
looked right on the demo data (whose investment wallet happens to be named
`w_invest`) but failed for anything the user creates.

Run each of these against a **user-created** wallet, not the seeded one — the
seeded ids hide the bug.

- **Every non-investment wallet is single-currency.** For each wallet that is not
  flagged `investment`, the set of account currencies inside it must equal
  `{wallet.currency}`. FAIL if any account's currency differs from its wallet's.
  Check the live data, not just the screen: a mismatched account is exactly what
  a later total will silently blend. An **investment wallet is the one carve-out**
  (`currencyMismatch` exempts it): it may hold accounts in several currencies, so
  it is checked by the next bullet instead.
- **A wallet's hero equals its parts.** The figure in the wallet hero must equal
  the sum of that wallet's own accounts (plus, for an investment wallet, the
  holdings inside them). FAIL if the hero and the donut disagree — they once
  showed different money in different currencies.
- **An investment wallet's pie is scoped to that wallet.** The pie must include
  only holdings held in that wallet's accounts, valued in the wallet's currency.
  FAIL if it draws the whole app portfolio, or converts to the display currency.
- **Investment wallets are found by their `investment` flag, never an id.** Create
  a *new* investment wallet (its id will be generated, e.g. `w_ab12cd`) and check
  net worth / the combined estimate. FAIL if the account balance is counted once
  as cash and again as the holdings inside it — an id-prefix test (`w_invest`)
  misses a user-made wallet and double-counts it.
- **Adding an account cannot mix currencies.** Open "Add account" and pick a
  wallet; the currency field must follow the wallet, and a save that would put a
  second currency in one wallet must be refused with a reason. FAIL if the form
  offers a free currency choice independent of the wallet.
- **Changing a wallet's currency cannot strand accounts.** Editing a wallet to
  another currency while it still holds accounts in the old one must be refused
  with a reason, not silently applied.
- **A transfer keeps each leg in its own currency.** A cross-currency transfer
  must show two amounts (from and arrives), each labelled with its own currency;
  a same-currency transfer shows one. FAIL if one figure is used for both legs
  across currencies.
- **Sending to a currency with no wallet offers to create one.** Pick a source
  account, then a destination currency the user keeps but has no wallet in (e.g.
  GBP account → AED). The flow must offer to create the wallet, and must not
  offer any wallet or account of another currency. FAIL if it silently defaults
  the destination to the source's own wallet — that is how an AED account got
  created inside a GBP wallet.
- **A transfer's destination list is filtered by currency.** Every wallet and
  account offered as a destination must be in the chosen currency. FAIL if a GBP
  wallet can be picked as the destination of an AED transfer, or vice versa.
- **Two wallets of one currency are both offered.** When a currency has more than
  one wallet, the destination step must list them all (and group accounts under
  the right one). FAIL if it assumes one wallet per currency and hides an
  account, or lumps two same-currency wallets into one row.

Fast signal (not a substitute for the live checks): grep the source for
`.startsWith('w_invest')` and for a currency filter that ignores `walletId`. Any
id-prefix test standing in for the `investment` flag is a FAIL on inspection.
Also grep the transfer editors for a wallet list built from `data.wallets`
unfiltered — a destination wallet list that is not filtered by the chosen
currency is a FAIL.

## 2. Empty vs corrupt data — correctness gate

The failure mode: an empty dataset is treated as corrupt and re-seeded, so the
user's deletions reappear as demo data.

- Write a structurally valid, **empty** dataset to storage, reload. PASS requires
  it round-trips as empty.
- PASS also requires that **genuinely malformed** data still re-seeds. Test both;
  a validator that accepts everything is as wrong as one that rejects everything.
- Confirm demo data is absent on a fresh profile: no demo-scale total, no demo
  merchant names, and no "reset to demo" affordance on a profile that was never
  seeded.

## 3. First run

- Clear storage, complete onboarding with a primary currency.
- PASS if onboarding (or the first screen) creates a wallet and an account, **or**
  clearly prompts for the first one.
- FAIL if the app lands on a home screen where every section is empty with no
  way forward.

## 4. Empty states

- With no holdings, open the investments tab. FAIL if a section header and filter
  chips render above a blank card.
- PASS if it shows an explicit empty state matching the pattern used elsewhere
  ("No accounts yet", "No holdings yet").
- Generalise: for each list screen, an empty list must say so and offer the next
  action. A CTA that opens an editor which cannot save is a FAIL — it must point
  at whichever prerequisite is actually missing.

## 5. Contrast — measure, do not eyeball

Walk every leaf text node in the live DOM, resolve the effective background by
walking up the tree, compute WCAG contrast. Run `scripts/contrast.mjs`.

Thresholds (constants of WCAG, not of this design):

| Text | Required |
|---|---|
| Under 24px, or under 18.66px bold | ≥ 4.5:1 |
| At or above 24px / 18.66px bold | ≥ 3.0:1 |

Check **light and dark** mode. Exclude the hero gradient block from the walk
(false positive ~1.08); sample its pixels separately.

Also confirm tab-label font size is at least 11px — below that it fails the
legibility floor regardless of ratio.

The tokens live in `src/ui/theme.ts`. A failure is normally a one-line token
change that fixes many rows at once.

## 6. Font-loading fallback

- FAIL if the app cannot render at all when font requests fail.
- PASS if a missing font degrades to system fonts after a timeout.
- If fonts are unavailable in the environment, report glyph rendering as
  UNVERIFIED even when the check passes.

## 7. Focus and semantics

- Tab through the main screens. Text inputs, including any search field, must show
  a visible focus indicator. FAIL if the default outline is removed with no
  replacement ring.
- Section headings must be exposed as headings (`h1`–`h6` or `role="heading"` with
  a level). A query returning empty is a FAIL.
- Landmark regions (`main`, `nav`, `banner`, or role equivalents) must exist.
- Interactive controls must be at least 44×44. Measure, do not assume.

## 8. Build hygiene

- No internal dev affordances (layout labs, A/B switches, debug panels) reachable
  in a build handed to testers. Check both the UI and any query-parameter switch.
- No fake device chrome on web — a hardcoded clock or platform-specific glyph
  codepoints render as tofu off their platform. FAIL if it ships to web.

## 9. Regression sweep

Confirm these still hold after any change:

- Every tab renders with no console errors.
- The currency switcher and any reporting currency filter still change the data.
- The hide-figures toggle still blurs figures, and is not defeated by contrast
  changes.
- Onboarding currency search still filters, and does not force uppercase on a
  mixed-case query.
- Long amounts still fit their row.
- Dark mode still follows `prefers-color-scheme`.

---

## Closed-items ledger

Checks confirmed already fixed. Keep running them — a regression is possible —
but stop treating them as open risks. Newest first.

**2026-11-06** (currency audit, `currency-audit.mjs`):

- **Net worth double-counted a user-made investment wallet** — `netWorth`
  excluded investment accounts by the id prefix `w_invest`. A wallet the user
  creates has a generated id, so its balance was summed as cash *and* its
  holdings as portfolio. Now the wallet's `investment` flag decides. Regression
  test: net worth is unchanged when an investment wallet's id changes.
- **An investment wallet's hero and pie described different money** — the hero
  summed cash, the pie drew the whole app portfolio converted to the display
  currency. The pie is now scoped to the wallet's own accounts, valued in the
  wallet's currency, with uninvested cash as its own slice; the hero is the sum
  of the same slices. Both rules are pinned in `finance.test.mjs`.

**2026-11-06** (from the pre-skill checklist, re-verified against the tree):

- **Reports due-row labelling** — rows now format with the block's own currency
  rather than a hardcoded fallback. Two `?? 'GBP'` fallbacks remain in the
  reporting screen (a trend-currency default and a transaction-row account
  fallback); confirm whether either is reachable before closing fully.
- **Re-seed trap** — the validator now documents an empty list as a valid empty
  ledger and only rejects non-arrays / wrong version.
- **Invest empty state** — renders an explicit empty card with a
  prerequisite-aware CTA (wallet → account → holding).
- **Focus ring** — the shared text input draws its own accent outline on focus.
- **Tab label size** — 11px.
- **Hide-figures control** — 44×44.
- **Contrast tokens** — light `text3`, `pos`, `neg`, `warn` and dark `text3`
  carry in-code notes recording the ratio they were raised to clear. Re-measure
  anyway; the notes are claims, not measurements.
- **Tab-bar layout lab** — removed from the source.
- **Fake status bar** — no hardcoded clock in the shell.

Stale-skill note: if any item above no longer matches the tree, move it back into
the open checks and correct this file.
