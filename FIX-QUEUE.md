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
| 7 | **Pies are optional** — a wallet may have none; hide all pie UI then | screens assume an investment wallet has a pie | new |
| 8 | **Notifications**: budget turns amber → notify, turns red → notify, upcoming planned payments → notify; each with a user-set lead time (day / hour / 30 min …) | not built | new |
| 9 | **Import takes multiple files at once**; the app asks the currency of each, then imports | not built | new |
| 10 | **Reports: custom time frame** — the user types their own window (4 days, 7 days, 2 weeks, 2 years …) **and can compare against a past date** | `finance.ts` → `PERIODS` is a fixed named list only | new |
| 11 | **Categories can have children** (more than one level deep) | `mutate.ts#addCategory` **refuses** a parent that is itself a child ("A subcategory cannot have its own subcategories"); `types.ts` documents one-level-only | reverse a decision |
| 12 | **PWA is installable** — manifest + service worker | no manifest or service worker | new |
| 13 | **Categories: a small settings icon** that taps straight through to `CategoriesScreen` to edit, from where categories are used (not only Settings) | categories are reachable only from the Settings row (`SettingsScreen.tsx:106`) | new |
| 14 | **Bottom sheets drag down to dismiss** — the user drags the sheet down with a hand | `Sheet` (`forms.tsx:39`) has a static grab handle but no drag gesture | new |
| 15 | **Replace long chip rows with dropdowns** wherever there are lots of chips | `Chip` rows in Reports (currency/period/compare/trend), Invest (view/group/kind), and the add sheet; a `ListPicker` dropdown already exists (`forms.tsx`) | change |
| 16 | **Add motion where it is suitable** — e.g. the bottom sheet follows the finger as it is dragged down, plus other tasteful motion (sheet/tab transitions, list entry, figure changes) | today only the `Modal` `animationType="slide"`, a 0.99 card press-scale and a row fade; no `Animated`, no animation library | new |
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
- Item 14: `Sheet` is used by every editor and the add sheet, so one drag-to-dismiss
  change covers all of them. The `Modal` uses `animationType="slide"`; dragging
  needs a gesture (PanResponder/Animated) and must respect reduced-motion.
- Item 15: "lots of chips" is the trigger — a short fixed choice (e.g. the 2–3
  Expense/Income/Transfer chips) can stay chips. The long ones (currency, period,
  compare, trend, view/group/kind) become dropdowns. Reuse `ListPicker`; do not
  build a second dropdown.
- Item 16: motion is a **feel** item, so keep it restrained and always honour
  reduced motion (`useReducedMotion`, `ui/a11y.ts`). The drag-to-dismiss (item 14)
  is the flagship case: the sheet should track the finger and settle open or closed
  on release. Decide whether to use the built-in `Animated` API or add
  `react-native-reanimated` — the project has no animation library today and
  deliberately keeps dependencies few, so prefer `Animated` unless it can't do the
  gesture. Motion must never delay a figure or block a tap.
