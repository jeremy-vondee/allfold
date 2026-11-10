# Fix queue

Decided changes that are **not built yet**. Docs (`docs/`, `README.md`,
`AGENTS.md`) already describe the decisions; the code has not caught up.

Jeremy adds to this list during doc review; work starts after the docs pass.
Delete an entry when its code change lands.

| # | Change | Where the code is now | Kind |
|---|--------|------------------------|------|
| 5 | **Sync is user-selectable** in Settings: auto-sync *or* never | decided as "required, no sync button" | reverse a decision |
| 6 | **Backup to the user's own Google Drive / Dropbox** | not built | new |
| 8 | **Notifications**: budget turns amber → notify, turns red → notify, upcoming planned payments → notify; each with a user-set lead time (day / hour / 30 min …) | not built | new |
| 9 | **Import takes multiple files at once**; the app asks the currency of each, then imports | not built | new |
| 11 | **Categories can have children** (more than one level deep) | `mutate.ts#addCategory` **refuses** a parent that is itself a child ("A subcategory cannot have its own subcategories"); `types.ts` documents one-level-only | reverse a decision |
| 15 | **Replace long chip rows with dropdowns** wherever there are lots of chips | `Chip` rows in Invest (view/group/kind) and the add sheet; a `ListPicker` dropdown already exists (`forms.tsx`) | change |
| 16 | **Add motion where it is suitable** — e.g. the bottom sheet follows the finger as it is dragged down, plus other tasteful motion (sheet/tab transitions, list entry, figure changes) | today only the `Modal` `animationType="slide"`, a 0.99 card press-scale and a row fade; no `Animated`, no animation library | new |

## Doc-only items (no code change)

- Audience is the general public, not one person — docs only.
- Never mention Trading 212 or any broker — docs only.
- Write about the app in the present tense; never "built today" / "this session".

## Notes

- Item 11: allowing arbitrary depth means every roll-up (reports, budgets) has to
  walk the tree, not assume two levels — check `finance.ts` roll-ups too. The
  `CategoryEditor` also assumes two levels: its "Move" field shows only on a main
  category with no children, and the add flow is "tap a category, then add under
  it". Both need revisiting.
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
