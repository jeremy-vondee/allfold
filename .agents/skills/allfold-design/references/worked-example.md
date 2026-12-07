# Worked example — the first Allfold audit (2026-11-15)

This is the shape to copy: the screen map, the findings table, the pass line,
and the MANUAL list. Read it before writing a report so the format matches.

**Caveat — the line numbers here are a snapshot.** They were correct on
2026-11-15 and will drift. Do not copy them into a new report; re-run `grep -n`
against the current tree and cite what you find. The *rules* the rows point at
("body is 15px", "no autocomplete attribute") are the durable part.

---

## Step 1 — the map (as reported)

- **Framework:** React Native + Expo (SDK 58) compiled to web via
  `expo export --platform web`. TypeScript, React 19. No router library.
- **Routes/screens:** hand-rolled stack + tabs in `src/state/nav.tsx`; the route
  table and render switch are in `src/ui/Root.tsx`.
- **Design system:** `src/ui/components.tsx` (Card, Hero, Row, Chip, Toggle,
  Empty, Progress, Figure, SectionHead, CappedList), `src/ui/forms.tsx` (Button,
  Field, TextField, ListPicker, DateField, Choice, Sheet, DeleteButton, Notice),
  `src/ui/shell.tsx` (AppBar, TabBar), `src/ui/charts.tsx`.
- **Theme tokens:** `src/ui/theme.ts` (light/dark palettes, `metric`, `type`,
  `font`, `motion`, `tabular`), resolved by `src/ui/ThemeProvider.tsx`. All text
  goes through `src/ui/Text.tsx`.

Main screens (16; skipped `CategoryEditor`, `BudgetEditor`, `PlannedEditor`,
`InvoiceEditor`, `PieEditor` — reached only from the screens below — and the
currency-picker sub-view inside `CurrencyScreen.tsx`). No pricing, no checkout,
no sign-up, no cart/profile exist.

| Screen | File |
|---|---|
| Onboarding (first run — the only "sign-up") | `src/screens/OnboardingScreen.tsx` |
| Wallets (home/landing) | `src/screens/WalletsScreen.tsx` |
| Wallet opened | `src/screens/WalletScreen.tsx` |
| Account opened | `src/screens/AccountScreen.tsx` |
| Holding opened | `src/screens/HoldingScreen.tsx` |
| Currency ledger + picker | `src/screens/CurrencyScreen.tsx` |
| Invest (tab) | `src/screens/InvestScreen.tsx` |
| Budgets (tab) | `src/screens/BudgetsScreen.tsx` |
| Insight (tab) | `src/screens/InsightsScreen.tsx` |
| Settings (tab) | `src/screens/SettingsScreen.tsx` |
| Add sheet (transaction/transfer/instrument) | `src/screens/AddSheet.tsx` |
| Editors (account/wallet/txn/transfer/holding/trade) | `src/screens/Editors.tsx` |
| Categories | `src/screens/CategoriesScreen.tsx` |
| Import | `src/screens/ImportScreen.tsx` |
| Backup | `src/screens/BackupScreen.tsx` |
| Pie (overview/holdings) | `src/screens/PieScreen.tsx` |

---

## Step 3 — the report (abbreviated)

Priority column: **HIGH** = blocks/slows the main action on a key screen or locks
someone out; **MEDIUM** = friction elsewhere; **LOW** = polish. Only failing or
UNSURE items are listed, HIGH first.

| Priority | Screen | Item # | What's wrong | Evidence | Suggested fix |
|---|---|---|---|---|---|
| HIGH | All (web PWA) | 89 | Browser Back and Android hardware Back are not wired to the in-app stack; no `history`/`popstate`/`BackHandler` anywhere, so the platform back gesture leaves the app instead of popping the sheet | `src/state/nav.tsx:91-107` | Push a history entry per route and map `popstate`/`BackHandler` to `nav.back()` |
| HIGH | All (keyboard users) | 114 | No visible focus state on any Pressable-based control; the outline is removed and only `TextInput` draws a ring | `src/ui/Text.tsx:65-69`; `src/ui/forms.tsx:921` (Button); `src/ui/components.tsx:563` (Chip) | Add an `onFocus` accent outline to Button, Chip, tabs and Row |
| HIGH | Planned payment editor | 106 / 43 / 57 / 79 | "Next due" is free-text `YYYY-MM-DD`, not the `DateField` every other editor uses — no picker, no validation, text keyboard | `src/screens/PlannedEditor.tsx:120-121` | Replace with `<DateField>` |
| MEDIUM | Invoice / Budget editor | 104 | Errors render in one `Notice` at the bottom of the sheet, far from the offending field | `src/screens/InvoiceEditor.tsx:249`; `src/screens/BudgetEditor.tsx:82` | Show the error under the field it concerns |
| MEDIUM | All (shared controls) | 113 | Tap targets under 44pt: `Chip` ~30px tall; section-action links and "Retry" are ~13/12px text with only `hitSlop: 8` | `src/ui/components.tsx:563-568`; `src/ui/RateNote.tsx:47-51` | Give chips `minHeight: 44`; make link actions 44pt targets |
| MEDIUM | All | 118 | Body text is 15px, not the 16px floor; the floor is 12 | `src/ui/theme.ts:184` (`body: 15`) | Raise `body` to 16 and re-check the ramp |
| MEDIUM | All | 120 | Body/row text sets no `lineHeight`; RN's default is tight (~1.2), not ~1.5 | `src/ui/components.tsx:560` (`rowSub`); no line-height token in `src/ui/theme.ts` | Add ~1.5 line-height to body/`rowSub` |
| MEDIUM | Hero (Wallets/Invest/Budgets/Wallet/Pie) | 112 | UNSURE — hero labels are translucent white over the brand blue; may fall under 4.5:1 | `src/ui/components.tsx:543,546` | Measure; darken the fill or use solid white |
| MEDIUM | Settings, Backup | 84 | Refresh/save actions have no loading or disabled state; can be tapped repeatedly | `src/screens/SettingsScreen.tsx:269,357`; `src/screens/BackupScreen.tsx:148` | Disable + spinner while the action runs |
| MEDIUM | Currency ledger | 86 | "Remove {cur} ledger" is destructive with no confirmation and no undo | `src/screens/CurrencyScreen.tsx:161` | Add the two-step confirm used elsewhere |
| MEDIUM | Settings, Invoice details | 80 | No `autoComplete`/`textContentType` anywhere; password managers cannot fill name/email | `src/screens/SettingsScreen.tsx:420`; `src/logic/invoiceDetails.ts:64` | Add correct `autoComplete` per field |
| MEDIUM | All editors | 81 | No per-field validation on blur; validation fires only on submit or a disabled save | `src/ui/forms.tsx:301-345` (`TextField`) | Validate on blur, show under the field |
| MEDIUM | All (shell) | 16 | No logo and no home affordance; the title does nothing, so a pushed screen is only left via the chevron | `src/ui/shell.tsx:38-66` | Tappable logo/title that returns to the Wallets root |
| MEDIUM | All | 90 | No global search; search exists only inside individual pickers | `src/ui/forms.tsx` (`ListPicker` search is local) | Add a search entry on the home screen |
| LOW | Add sheet | 4 / 5 | Two identical-looking Chip rows at the top compete; the Transfer chip is hardcoded `on={false}` | `src/screens/AddSheet.tsx:134-142`, `:237-241`, `:240` | Collapse to one control; drive the Transfer chip's state |
| LOW | Onboarding, Wallets, Invest | 21-25 | Several accent highlights per screen dilute the one standout | `src/screens/WalletsScreen.tsx:83-107` | Reserve accent for the single main action |
| LOW | App entry | 34 | Loading state is a centred spinner, not a skeleton | `App.tsx:44-49` | Use a skeleton of the shell |
| LOW | Settings | 42 | ~5 inert "Not built" rows add noise | `src/screens/SettingsScreen.tsx:206-213` | Group "coming soon" into one collapsed section |
| LOW | Account screen | 97 / 98 | Empty states are bare text with no action | `src/screens/AccountScreen.tsx:113,199` | Use `<Empty>` with a create action |
| LOW | Invest screen | 117 | The "live price" indicator is a green dot carrying meaning by colour alone | `src/screens/InvestScreen.tsx:405-411` | Add a text/`accessibilityLabel` |
| LOW | Holding, Settings | 66 / 67 | Some controls are text-with-onPress styled as links but act as buttons | `src/screens/HoldingScreen.tsx:476-487`; `src/screens/SettingsScreen.tsx:269` | One consistent button/link style |
| LOW | All delete flows | 93 | No undo; deletion is confirm-only | `src/screens/Editors.tsx:326` | Offer undo after delete |
| LOW | Holding screen | 46 | "Buy more"/"Sell" sit below two long stat cards, burying the key action | `src/screens/HoldingScreen.tsx:255-` | Move the buy/sell actions above the stats |
| LOW | Onboarding | 122 | Intro paragraphs are centre-aligned | `src/screens/OnboardingScreen.tsx` (`lede`) | Left-align body copy |
| LOW | Editors | 14 | "Delete" sits directly under "Save" | `src/screens/Editors.tsx:325-326` | Add separation between save and delete |
| LOW | Import | 26 / 35 | Multi-step import shows counts but no step/progress indication | `src/screens/ImportScreen.tsx` | Add a step indicator |

**N/A items:** pricing plans (7, 8), cart/profile (17), phone/card grouping (39),
sign-up-before-trial (72 — the app needs no sign-up), and all of **TRUST &
PRICING** (128-132) — there is no pricing page, trial, checkout or refund flow.

**Screens that passed every applicable item:** Currency (ledger view), Backup,
Categories, Category editor, Pie, Budget editor, Import, Insight, Wallet.
(Items 16 and 114 are shell-level, so they apply app-wide.)

---

## Step 3c — the MANUAL list (as reported)

- **Real tap sizes (113):** open the preview on a phone and tap chips, "+ Add"
  links and "Retry" one-handed.
- **Contrast (112):** screenshot the hero and legend, run a contrast checker on
  `rgba(255,255,255,.8)` over the brand fill.
- **Back behaviour (89):** in a real browser open a wallet, then press Back; on
  Android press hardware Back inside a sheet.
- **Focus/keyboard (114):** Tab through a form and confirm focus is visible on
  buttons, chips and tabs.
- **Load timing (31-35):** throttle to Slow 3G and time first paint and the font
  spinner.
- **Reduced motion (116):** toggle the OS setting, confirm the transitions drop.
- **Autofill (80):** test a password manager against the issuer-name and
  customer-email fields.
- **Screen reader (112-117):** run VoiceOver/TalkBack over Wallets, the Add sheet
  and a holding.
- **Feel of the Add sheet (1, 4):** watch a first-time user record an expense —
  does the two-chip-row top cause hesitation?

---

# Second worked example — the accessibility pass (2026-11-29)

The full report is `docs/reviews/ios-hig-2026-11-29.md` in the repo. What it adds
to the shape above is the **measurement-first** half: four of its five findings
were numbers, not readings.

**What was measured, and with what.**

| Question | Tool | Result |
|---|---|---|
| Are targets 44pt? | `scripts/measure-targets.mjs` | text links 17px, range chips 29px, strip 33px |
| Is focus visible? | read `getComputedStyle(activeElement).outline` | `none` on every input |
| Any text under 12? | the same sweep, font sizes | 2 labels at 11px on Budgets |
| Does the hero pass AA? | the `allfold-verify` contrast walker | 7 failures: 4.50 / 3.27 / 3.10 |
| Is a target bigger than it looks? | `elementFromPoint` 12px above a link | no — RNW has no `hitSlop` |

**The lesson worth copying.** Three of those were invisible in source: the link
was a `Pressable` around a `Text` (17px, no style to read), the focus ring was
*absent* rather than wrong, and the 11px was a literal buried in a screen's style
block. Only the sweep found them. Read the code for *intent*; measure the build
for *facts*.

**And the one it could not settle.** The hero's contrast is a documented
trade-off, not a defect, so the report gave three measured options and asked. A
rubric that scores a deliberate decision as a failure is a rubric nobody trusts.
