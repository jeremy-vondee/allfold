# Design audit — 2026-11-29 (re-audit with the merged skill)

Run with `.agents/skills/allfold-design/` — the skill that merged the 132-item UX
checklist with the iOS design-review rubric, the SwiftUI patterns, the Liquid
Glass rules and WCAG 2.2. Read-only: nothing in this report has been fixed.

Measured against the running web build (`localhost:12000`, 390×844, Chromium via
`playwright-core`), the repo's WCAG walker
(`.agents/skills/allfold-verify/scripts/contrast.mjs`), and
`scripts/measure-targets.mjs` from the new skill.

## What was measured, and what was not

| Dimension | Method | Result |
|---|---|---|
| Contrast, both themes | walker, 348 text nodes per theme | **0 failures** |
| Targets, five tabs | `measure-targets.mjs` | **PASS**, nothing under 44 |
| Targets, pushed screens | same sweep extended to wallet / account / holding / add sheet | **1 failure** (below) |
| Text sizes | same sweep | PASS (nothing under 12) |
| Type ramp closed | `grep fontSize:` | **fails** — 8 screens hand-roll sizes |
| Empty states | read every list screen | **2 idioms**, 3 weak cases |
| Motion | `grep Animated.` × `useReducedMotion` | **clean** |
| List caps | `tests/listCaps.test.mjs` | **pass** |
| Visual pass | screenshots: Wallets, Wallet, Invest, Budgets, Insight, Settings, add sheet, light + dark | 6 findings |

**Not visually verified:** Account, Holding, Pie, and the editor sheets (the web
build's rows did not navigate reliably under automation in this run; the account
row click was swallowed). Those were checked by source and by the target sweep
only — marked UNVERIFIED where it matters.

## Scores

| Screen | Score | Why |
|---|---|---|
| Wallets | 8 | clear hierarchy, real empty state with an action, honest estimate labelling |
| Invest | 8 | the best-built screen: two-level toggle, labelled gain, delayed-not-live copy |
| Insight | 8 | pager and strip measured and fixed; window controls explicit |
| Settings | 8 | one row = one idea; switches now read as rows |
| Wallet | 7 | good bones, but a name truncates early and the FAB covers a control |
| Budgets | 7 | the amber bar renders brown; the row's dominant figure disagrees with the hero |
| Account / Holding / Pie / editors | UNVERIFIED | source + sweep only |

## Findings

| # | Priority | Screen | What | Evidence | Fix |
|---|---|---|---|---|---|
| 1 | **HIGH** | all scrollable screens | The floating **+** sits on top of a live control at rest — a row's toggle, a progress bar, a chevron. Content padding is 96; the button's own top edge is at `tabbar 74 + 12 + 64 = 150` from the bottom, so the last row is **42px short** of clearing it, and horizontally it spans x 308–372 where every row's toggle and chevron live | `app/src/screens/WalletScreen.tsx:221` (`paddingBottom: 96`), repeated in 12 screens; FAB at `app/src/ui/shell.tsx:190`; visible in the Wallet, Budgets and Settings screenshots | raise to ≈160 (`metric.tabbar + 64 + 12` + air) on every screen that shows the FAB. Note the sweep does **not** catch this: a covered target is still 44pt tall |
| 2 | MEDIUM | Wallet, Account | The `Edit` action is **23×45** — under WCAG 2.2's 24×24 minimum width and far under 44. Every longer label (`+ Add`, `Manage`, `Add`) passes, so only the shortest one fails | `app/src/ui/components.tsx:717` — `sheadAction` has vertical padding only | add `paddingHorizontal: 11` with `marginHorizontal: -11` |
| 3 | MEDIUM | Budgets | The amber budget bar renders **brown/olive**. One token is doing two jobs with opposite contrast needs: `warn` is darkened for *text* AA, then used as a 3px *fill* where 3:1 is enough | `app/src/ui/theme.ts:83` (`warn: '#8a5a00'`) used as the bar colour at `app/src/ui/components.tsx:503`; screenshot | split the token: keep `warn` for text, add `warnFill` (`#f5a524` light / `#ffb020` dark) for fills |
| 4 | MEDIUM | Wallet, lists | Account names truncate early — "Monzo Curre…" on a 390px screen with visible room to spare. The amount column claims 58% of the row, and the toggle plus chevron take another ~70px | `app/src/ui/components.tsx:672` (`rowAmt: maxWidth: '58%'`) | drop to ~46%, or let the amount shrink before the title |
| 5 | MEDIUM | 8 screens | **The type ramp is not closed.** `type` declares 12–34 in eight steps; screens hand-roll 30, 22, 16, 15, 14 and 12 instead of referencing it — and the app's "big number" is 34 on the tab heroes but 30 on four pushed screens | `AccountScreen.tsx:276`, `CurrencyScreen.tsx:278`, `GoalScreen.tsx:855`, `HoldingScreen.tsx:1106` (`fontSize: 30`); `InvestScreen.tsx:658` uses `type.hero` | add `type.big = 30` (or use `hero`), then replace the literals |
| 6 | MEDIUM | Account, Budgets, Insight | **Two empty-state idioms.** `Empty` (message + optional action) on Wallets and Invest; a bare `Text` elsewhere, so an empty account says "No transactions yet." with no way forward | `app/src/screens/AccountScreen.tsx:233`; `BudgetsScreen.tsx:204`; `InsightsScreen.tsx:1154` | route every list empty state through `Empty`, with an action where one exists |
| 7 | LOW | everywhere | Section heads are **uppercase and tracked** (`BUDGETED THIS MONTH`, `THIS WALLET`, `ACCOUNTS IN GBP`). iOS uses sentence case for labels; tracked caps is a web idiom | `SectionHead` in `app/src/ui/components.tsx`; every screenshot | decide: keep as brand voice, or move to sentence case in one pass |
| 8 | LOW | Budgets | The budget **row** leads with *remaining* (£135.78 "left") while the **hero** leads with *spent* (£498.15 of £715). The two figures on one screen answer different questions | screenshot; `BudgetsScreen` row vs hero | make the row lead with spent, or label both explicitly ("spent" / "left" as the row's own first word) |
| 9 | LOW | Budgets | The empty state names the action ("Set one to track a category against a limit") but the action is in the section head above, not in the message | `app/src/screens/BudgetsScreen.tsx:204` | use `Empty`'s button |

### Not a finding, deliberately

- **The hero's white text measures 4.50:1** — exactly AA, zero headroom. The
  walker passes it and the product owner has the brand-colour decision open
  (`#1f4fd8` clears all seven walker entries with room). Recorded, not re-raised.
- **Uppercase heads, the floating button, no swipe-to-delete** are design-language
  choices recorded in `AGENTS.md`, not defects. #7 asks whether the choice still
  holds; it does not assert a bug.

## MANUAL

- **Tap comfort on the phone.** The sweep proves the boxes are ≥44; only a thumb
  proves they feel right, especially the new padded text links.
- **The amber.** #3's fix is a colour judgement: `#f5a524` on the bar reads amber
  on a screen, `#8a5a00` reads brown. Worth looking at both on the device.
- **Holding and Account screens** — not visually verified this run.
- **Reduce Motion on a device** — the web build's `prefers-reduced-motion` path
  was checked in code and in `index.html`, not on hardware.

## The one-line verdict

The app is in good shape: contrast clean in both themes, every tab's targets at
44, motion disciplined, lists capped. The real defects are **one shared layout
constant** (the FAB clearance, #1) and **one shared token doing two jobs** (#3).
Both are single-line changes with a wide blast radius — fix them first.

---

# Dimension 10 — how detectable is "AI slop"?

**Score 8/10.** At a glance, roughly **2 in 5** designers would guess "AI or
template"; after a minute of real use, **1 in 20**. The read is carried entirely
by the surface convention, and killed entirely by the substance.

## The tell checklist, scored

| Tell | Present? | Evidence |
|---|---|---|
| Lorem / placeholder / dummy copy | **No** | `grep -i lorem\|TBD\|dummy src/` → nothing |
| Marketing adjectives ("seamless", "supercharge", "unlock") | **No** | 0 hits in 5,296 copy strings |
| Exclamation marks / hype punctuation | **No** | 0 in 5,296 strings |
| Purple gradient, glow, glassmorphism | **No** | no `shadowColor`, no `BlurView`; gradients exist only as chart area fills (`charts.tsx:280,445`) |
| "New ✨" badges, pulsing elements | **No** | — |
| Three-column feature grid on a phone | **No** | — |
| Numbers that do not add up | **No** | demo budgets reconcile to the penny: 184.22+196.85+64.10+52.98 = **498.15** of 320+200+150+45 = **715** |
| Emoji as decoration | **Partly** | emoji are the icon system by design (`data/icons.ts`, 180 glyphs) and are user-chosen wallet avatars — deliberate, but a first run of the demo looks stock |
| Uppercase tracked section labels | **Yes** | `BUDGETED THIS MONTH`, `THIS WALLET`, `ACCOUNTS IN GBP` — the single strongest template tell |
| Blue hero card + two KPI columns | **Yes** | the most-copied layout in AI-generated finance UIs; 6 screens use it |
| One surface treatment everywhere | **Yes** | 21 of 31 screens are white 16px-radius cards on grey; no quieter body or louder moment |

## What kills the AI read

- **Domain depth no generator produces.** Rollover bases that keep
  `payout + principal = face − paid`; AER vs Gross compounding; rate changes that
  apply forward only; pie drift against target weights; import mapping that reads
  a direction column before an amount column. These are decisions, not prose.
- **Honest caveats in the product voice**: "Free feeds are delayed, not
  tick-by-tick"; "reference rates, updated hourly"; "≈ converted estimate".
- **Craft**: a closed 12px floor, tabular figures for money, a self-hosted font,
  a hand-built vector logo, `metric.pad` used for every left edge.

## The finding that matters most

Slop is diagnosed by **craft defects and dead ends**, not by palette. The three
things in this report that make the app read as machine-made are all defects, not
style: the floating **+** covering a control (#1), names truncating early (#4),
and two different empty-state idioms (#6). Fixing those does more for "this is a
real product" than any restyle of the hero.
