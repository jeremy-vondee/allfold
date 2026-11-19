# Allfold — what the app does, and how each thing is checked

This is the inventory the verification run works through: **every behaviour the
app claims**, each with the observable result that counts as PASS and the one
that counts as FAIL. `references/checks.md` defines the *rules*; this file maps
the rules onto *features*, so nothing is verified twice and nothing is missed.

Read it with the checks file open. Where a feature has a rule in `checks.md`,
the rule's number is named — do not restate the threshold here, read it there.

Status column for a run: leave it blank in the template, mark each PASS / FAIL /
UNVERIFIED as you go. "UNVERIFIED" needs a reason (not built, no key, no sensor).

---

## A. Onboarding and first run

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| A1 | First run asks for a primary currency | A currency is chosen and the choice sticks across reload | Lands on an empty home screen with no way to start |
| A2 | Primary currency is configurable, not fixed to GBP | Any supported code can be primary; figures follow it | GBP is assumed anywhere the user chose otherwise |
| A3 | Currency search filters the list | Typing narrows the list; mixed-case query is not forced uppercase | Search does nothing, or uppercases the query |
| A4 | A fresh start is empty, not demo data | New profile shows no demo merchants, no demo-scale total | Demo data appears on a profile the user never seeded |
| A5 | The first wallet/account is created or clearly offered | Onboarding (or the first screen) creates one, or prompts | Every section empty with no forward action |

Rules: `checks.md` §2 (empty vs corrupt), §3 (first run).

## B. Wallets and currencies — the core money rules

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| B1 | Each currency is its own ledger | A wallet's total is an exact sum in its own currency | Two currencies are blended into one figure |
| B2 | One currency per wallet | Every account in a wallet is the wallet's currency | A wallet holds accounts of a second currency |
| B3 | A wallet total is never converted | The wallet shows its own units (a naira wallet reads in naira) | A converted figure sits under the wallet's own symbol |
| B4 | The estimated total combines wallets correctly | Each wallet converted once into the display currency, then summed | A wallet counted twice, or an investment wallet's cash and holdings both counted |
| B5 | Adding an account follows the wallet's currency | The currency field is fixed by the chosen wallet | The form offers a free currency independent of the wallet |
| B6 | A wallet's currency cannot change under its accounts | Editing is refused with a reason while accounts remain | The change applies and strands accounts in the old currency |
| B7 | Adding a currency adds a wallet, not a second ledger | "+ Add currency" creates a wallet in that currency | It adds a currency code with no wallet behind it |
| B8 | Deleting a wallet is guarded | Refused (with reason) if it still holds accounts or money | Deletes silently, orphaning accounts |

Rules: `checks.md` §1 (labelling), §1b (one currency per wallet). Run
`scripts/currency-audit.mjs` first — it covers B1, B2, B4, B5, B6 against the
app's own logic.

## C. Accounts

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| C1 | An account has a balance in one currency | The balance shows in the account's currency | Balance converted and mislabelled |
| C2 | An account's balance is the user's number | Editing sets the balance directly | Transactions silently overwrite a typed balance |
| C3 | Investment accounts hold holdings | The account shows its portfolio value and all-time change | Holdings shown on a non-investment account, or nowhere |
| C4 | A non-display currency shows its conversion | The converted figure is labelled in the display currency | A converted figure labelled with the account's own symbol |
| C5 | Deleting an account is guarded | Refused (with reason) when it holds holdings or money | Deletes silently, orphaning holdings/transactions |

Rules: `checks.md` §1, §1b.

## D. Transfers

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| D1 | Same-currency transfer shows one amount | One figure, both legs in the same currency | Two figures for one currency |
| D2 | Cross-currency transfer shows two amounts | "from" and "arrives", each labelled with its own currency | One figure reused for both legs across currencies |
| D3 | A missing destination is offered, not blocked | The add sheet shows a CTA that opens the wallet/account editor pre-set to the chosen currency; the transfer editor, which cannot push another editor without losing the one being edited, names the missing wallet/account in words | Save disabled with no explanation |
| D4 | The destination currency is chosen before the wallet | A currency step lists every currency the user keeps, source first | Only existing wallets are listed, so a walletless currency is unreachable |
| D5 | Editing a transfer keeps both legs consistent | Amounts recompute from the rate | A stale amount is saved for one leg |
| D6 | Sending to a currency with no wallet is one step, not two | "Add an {CUR} account" opens the account editor with that currency set and no wallet; saving creates the wallet and the account together; no wallet or account of another currency is offered | The user must create a wallet first and come back, or the destination defaults to the source's wallet |
| D7 | The destination list is filtered by currency | Every wallet and account offered is in the chosen currency | A GBP wallet can be picked as the destination of an AED transfer |
| D8 | Two wallets of one currency are both offered | All of them are listed, accounts grouped under the right one | One is hidden, or two are lumped into a single row |
| D9 | An account's wallet is created with it, in its currency | `addAccountWithWallet` reuses a wallet in the currency or makes one, so `new::AED` lands the account in an AED wallet; an explicit wrong-currency `walletId` is refused | The wallet falls back to `wallets[0]`, so a GBP wallet receives an AED account |

Rules: `checks.md` §1b (transfer bullets).

## E. Investments

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| E1 | An investment wallet is flagged, not named | A user-created investment wallet behaves the same as the seeded one | An id-prefix test (`w_invest`) misses a user-made wallet |
| E2 | An investment wallet's hero and pie agree | The slices sum to the hero (cash + this wallet's holdings, in the wallet's currency) | The hero shows cash while the pie shows the whole portfolio |
| E3 | The pie is scoped to the wallet | Only holdings in this wallet's accounts appear | Every holding in the app appears in every wallet |
| E4 | Allocation can group by kind, by holding, or by sector | All three groupings render, slices add up to the portfolio, and a holding with no sector lands in "Unclassified" rather than vanishing | One grouping draws the wrong set or a stale total, or an unsectored holding is dropped |
| E5 | Instrument search finds a symbol, and is reachable from Invest | Typing a ticker returns matches; picking adds the holding; a "Find an investment" row on Invest opens the search with the field focused | Search returns nothing, picking adds nothing, or the only route in is a form the user has to notice a field in |
| E6 | A holding shows its live movement | With the feed on, price, day change and value follow the quote, and every screen showing a quote carries the same delay caveat | Stored price shown while the feed is on and fresh, or a quote shown with no "delayed" note |
| E7 | With no quotes, figures fall back to the stored price | Every figure matches the pre-feed behaviour | Blank or zero figures with the feed off |
| E8 | Live prices are off until enabled, and say what they send | The setting is off by default and explains the key and the data sent | The feed runs without consent |
| E9 | Empty investments state is explicit | "No holdings yet" with a prerequisite-aware CTA | Headers and chips above a blank card |
| E10 | Adding a holding needs an account first | The CTA points at the missing account | The editor opens and cannot save |
| E11 | The feed tracks on its own, and admits when it fails | With the feed on, a batch older than the TTL re-polls without a tap, returning to the app refreshes, and a failed fetch says so on the hero rather than reading as "still loading" | A stale price sits on screen looking current, or a rejected key is indistinguishable from an empty wait |

Rules: `checks.md` §1b (pie + flag), §4 (empty states).

## F. Budgets, categories and planning

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| F0 | Recording an income or expense picks the currency first | The transaction form has a currency step listing every currency the user keeps; choosing one with no account shows "Add an {CUR} account", which opens the account editor pre-set and creates the wallet with the account | A kept currency with no account is unreachable — the form offers only existing accounts, so the way out is to leave, open Wallets, and come back |
| F1 | Spending totals per category | Each category shows its spend | Categories sum across currencies |
| F2 | A budget is per currency | A GBP budget is compared only to GBP spend | A budget in one currency measured against spend in another |
| F3 | The category catalogue is the live list | The list shown is the catalogue (e.g. "40 categories") | An orphaned/duplicate suggestion list drives the UI |
| F4 | Categories can be added and edited | New category appears everywhere it is used | Added to one place only |
| F5 | Planned payments show in the window | Payments inside the window are listed, soonest first | Late payments listed as upcoming |
| F6 | Planned payments are per currency | Filtering by currency shows only that currency | Totals mix currencies |

Rules: `checks.md` §1, §1b.

## G. Insight

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| G1 | Period selection changes the data | Switching period changes the figures | The period control does not affect the numbers |
| G2 | Wallet and currency filters change the data | Each filter narrows the figures | A filter does nothing |
| G3 | "All currencies" does not silently sum across currencies | Either one honest combined figure with a stated basis, or clearly separated | A single total that adds currencies the copy says are never added |
| G4 | Forecast totals are labelled in the right currency | "Upcoming"/"projected" use the chosen currency | A hardcoded currency fallback shows |
| G5 | Transactions stay in their own currency | Each row's symbol matches its number | A row converted but labelled with its own symbol |

Rules: `checks.md` §1, §1b.

## H. Settings, privacy and data

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| H1 | Hide-figures blurs every amount | All figures blur; the toggle is reachable and ≥ 44×44 | Some figures stay readable |
| H2 | Data is local-only on this build | No account is claimed; the copy says local | A sync/account affordance that cannot work |
| H3 | Export/import is honest about state | "Not built" affordances are visibly inert, not fake | A control that looks live but does nothing |
| H4 | Live-prices key is handled safely | The key is not shown in plain text or logged | The key appears in the DOM or console |
| H5 | Security rows do not claim unbuilt features | Face ID / wipe rows say they need the native build | A security claim the build cannot keep |
| H6 | Short numbers is a display choice only | Toggling changes formatting, not stored values | Values are rounded in storage |

Rules: `checks.md` §1, §8 (build hygiene), §9 (regression sweep).

## I. Cross-cutting (every screen)

| # | Behaviour | PASS | FAIL |
|---|---|---|---|
| I1 | Every tab renders without console errors | Zero page errors on each tab | Any uncaught error |
| I2 | Text meets WCAG contrast | ≥ 4.5:1 (or 3.0:1 large) | Below threshold |
| I3 | Controls are ≥ 44×44 | Measured, not assumed | Below |
| I4 | Headings and landmarks are exposed | Headings and `main`/`nav` present | Missing |
| I5 | Focus is visible | A focus ring on every input | Outline removed with no replacement |
| I6 | Long amounts fit their row | Largest figure does not overflow | Truncated or clipped |
| I7 | Dark mode follows the system | Colours switch with `prefers-color-scheme` | Stays light (or dark) |
| I8 | The app renders if fonts fail | Falls back to system fonts | Blank screen when the font request fails |

Rules: `checks.md` §5 (contrast), §6 (fonts), §7 (focus/semantics), §8, §9.

---

## How to use this list in a run

1. Run the automatable checks first: `currency-audit.mjs` (B1–B6), then
   `contrast.mjs` (I2), then `probe.mjs` for a console-error sweep (I1).
2. Walk the remaining tables on a **user-created** wallet and account — the
   seeded demo ids hide the wallet bugs (B2, E1, E2).
3. Mark every row. A row that cannot be exercised is UNVERIFIED with a reason.
4. Any FAIL becomes a finding in `references/findings.md` and, if it is a new
   class of bug, a new rule in `references/checks.md`.
