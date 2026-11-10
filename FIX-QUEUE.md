# Fix queue

Decided changes that are **not built yet**. Docs (`docs/`, `README.md`,
`AGENTS.md`) already describe the decisions; the code has not caught up.

Jeremy adds to this list during doc review; work starts after the docs pass.
Delete an entry when its code change lands.

| # | Change | Where the code is now | Kind |
|---|--------|------------------------|------|
| 1 | **Theme follows the system preference** (default becomes `system`) | `ThemeProvider.tsx` → `DEFAULT_THEME = 'dark'` | reverse a decision |
| 2 | **Price tracking is always on** — remove the toggle and the key field | `Settings` carries `livePrices` + `quoteKey`; `quotes.ts` gated on them | reverse a decision |
| 3 | **FX fee is entered by the user**; after a trade, ask whether to save it as their default | `orderSize.ts` → `T212_FX_FEE_RATE = 0.0015` hardcoded; `Editors.tsx` shows a fixed 0.15% | reverse a decision + rename |
| 4 | **No default currency** — the user picks their first at onboarding; that becomes the primary | onboarding + `store.ts` seed default to GBP | reverse a decision |
| 5 | **Sync is user-selectable** in Settings: auto-sync *or* never | decided as "required, no sync button" | reverse a decision |
| 6 | **Backup to the user's own Google Drive / Dropbox** | not built | new |
| 8 | **Notifications**: budget turns amber → notify, turns red → notify, upcoming planned payments → notify; each with a user-set lead time (day / hour / 30 min …) | not built | new |
| 9 | **Import takes multiple files at once**; the app asks the currency of each, then imports | not built | new |
| 11 | **Categories can have children** (more than one level deep) | `mutate.ts#addCategory` **refuses** a parent that is itself a child ("A subcategory cannot have its own subcategories"); `types.ts` documents one-level-only | reverse a decision |
| 12 | **PWA is installable** — manifest + service worker | no manifest or service worker | new |
| 15 | **Replace long chip rows with dropdowns** wherever there are lots of chips | `Chip` rows in Reports (currency/period/compare/trend), Invest (view/group/kind), and the add sheet; a `ListPicker` dropdown already exists (`forms.tsx`) | change |
| 17 | **Invoices** — record what someone owes you (a person, an amount, a due date) and mark it paid, shown **on by default** beside planned payments | not built; planned payments model the outgoing case only | new |

## Doc-only items (no code change)

- Audience is the general public, not one person — docs only.
- Never mention Trading 212 or any broker — docs only (the code constant `T212_FX_FEE_RATE` is covered by item 3).
- Write about the app in the present tense; never "built today" / "this session".

## Notes

- Item 3: the FX fee is recorded on a trade as `fxFee` (separate from `fee`) and
  must keep that behaviour; only the *source* of the number changes.
- Item 10: the existing named periods stay; the custom frame is added *beside*
  them, not instead of them.
- Item 11: allowing arbitrary depth means every roll-up (reports, budgets) has to
  walk the tree, not assume two levels — check `finance.ts` roll-ups too. The
  `CategoryEditor` also assumes two levels: its "Move" field shows only on a main
  category with no children, and the add flow is "tap a category, then add under
  it". Both need revisiting.
- Item 15: "lots of chips" is the trigger — a short fixed choice (e.g. the 2–3
  Expense/Income/Transfer chips) can stay chips. The long ones (currency, period,
  compare, trend, view/group/kind) become dropdowns. Reuse `ListPicker`; do not
  build a second dropdown.
