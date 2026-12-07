---
name: allfold-design
description: The one design skill for Allfold — judge it, review it, or change it. Use whenever the user asks to "review the design", "do a UX audit", "UI audit", "usability review", "check the screens", "does this look right", "does this feel iOS", "polish this screen", "make it feel more Apple", "check accessibility", "check contrast", "check tap targets", "why does this look off", "design review before we ship", or wants any visual, interaction or accessibility judgement about this app (or any React Native / Expo app in this workspace). It merges five sources — the 132-item UX checklist, the iOS design-review rubric, SwiftUI interaction patterns, Liquid Glass principles and WCAG 2.2 accessibility — re-mapped to React Native and to this app's own tokens, and it measures in a browser wherever the answer is a number. Read-only until the user approves fixes.
---

# Designing and reviewing Allfold

One skill, five sources. Each contributed the part that survives a framework
change; the parts that did not survive are written down as such, so nobody
re-derives them:

| Source | What it gave | What it could not give |
|---|---|---|
| `ux-audit` (this repo, 2026-11-15) | The 132-item checklist, the evidence-first report, the read-only discipline | — it was the skeleton |
| `ios-design-review` (gstack) | The ten dimensions, the 0-10 scoring, "no score below 7 without evidence" | It drives a device daemon this workspace does not have |
| `swiftui-patterns` (ECC) | State ownership, view identity, work out of render, lazy containers | SwiftUI code; the *ideas* map to React, the syntax does not |
| `liquid-glass-design` (ECC) | Layering, material reserved for chrome, contrast on translucency | iOS 26 `glassEffect`; the app has no glass and must not fake one |
| `accessibility` (ECC) | POUR, the Web/iOS/Android→RN mapping, target sizes, focus, modals | Nothing material — it ports almost whole |

## The doctrine

**Measure where a number exists; read the code where it does not; never assert
either.** Four rules follow, and they are what keeps this skill useful across
redesigns:

- **Derive from the repository.** Find screens by listing `src/screens/` and
  reading `src/state/nav.tsx` + `src/ui/Root.tsx`; find tokens in
  `src/ui/theme.ts`; judge a shared component (`src/ui/components.tsx`,
  `forms.tsx`, `shell.tsx`, `Text.tsx`) **once**, where it is defined, not at each
  call site. Never carry a file path, hex value or line number in this skill —
  they move.
- **State the rule, not the snapshot.** "Targets are ≥44pt" survives a redesign.
  "The chip is 30px" is a fact about one commit.
- **A ratio in a comment is not a measurement.** Resolve the token, resolve the
  surface it is actually drawn on, then compute. The hero's own comment claimed
  AA and measures 4.50 — the boundary — for years.
- **UNSURE and MANUAL are answers.** If the code cannot settle it, say so and say
  how a human checks it. Inventing a finding to fill a row is worse than a gap.

## Two modes

**Review** — read-only. Read files, run read-only commands (`ls`, `grep`,
`git log`), and measure the running build. Produce the report. Stop.

**Change** — only after the user approves specific items. Fix them one at a
time, show each diff, then re-measure the thing you changed. A design change
that is not re-measured is a claim, not a fix.

## The ten dimensions

Score each 0-10 per screen. Bands: **8-10** solid, **5-7** needs work, **≤4**
broken — and anything under 7 needs the evidence and the trade-off spelled out,
because the user decides whether to take it.

| # | Dimension | Good, in this app | How to measure |
|---|---|---|---|
| 1 | Typography hierarchy | One closed ramp (`type` in `ui/theme.ts`), every size from it, no literal font sizes, nothing under 12 | `grep -n "fontSize: [0-9]" src/` — a literal is the finding |
| 2 | Spacing rhythm | `metric.pad` for every horizontal inset; card/hero gaps from tokens; safe areas respected | `grep -n "paddingHorizontal: 1[0-9]" src/` |
| 3 | Colour hierarchy | One accent for the primary action; `text → text2 → text3` in that order; destructive distinct; both themes | Resolve every token pair against the surface it sits on; run the walker |
| 4 | Touch targets | ≥44pt for every control, including text links and chips | `scripts/measure-targets.mjs` (a sweep, not an eyeball) |
| 5 | States | Loading, empty, error and success each present and intentional; an empty state offers the way to fill it | Read the screen for each branch |
| 6 | Accessibility | Label, role and state on every control; focus visible for a keyboard; reduce motion respected; never colour alone | `references/accessibility.md`, `tests/a11y.test.mjs` |
| 7 | Animation discipline | One speed token, ≤2 concurrent, every animation yields to reduced motion, none blocks a tap | `grep -n "Animated\.\|duration" src/` |
| 8 | iOS idiom | Native-feeling presentation: sheets from the bottom, a real back-stack, no web chrome on a phone | Compare against `references/patterns.md` |
| 9 | Information density | One idea per screen; unbounded lists through `CappedList`; no horizontal scroll | `tests/listCaps.test.mjs` |
| 10 | AI slop | Flat brand surfaces, real data, no gradients-as-decoration, no lorem, no invented metrics | Read the screen with fresh eyes |

Detail, thresholds and per-dimension failure modes: `references/rubric.md`.

## Non-negotiables

These have each cost real debugging time. Breaking one is a regression, not a
style choice.

- **A target is 44pt, and `hitSlop` is not how.** react-native-web has **no**
  `hitSlop` implementation, and the web build ships. Grow `paddingVertical` and
  cancel it with the same negative `marginVertical`: the ink does not move, the
  target does. Applied in `sheadAction`/`chip`/`chipCompact` (`ui/components.tsx`),
  `pauseTap` (`BudgetsScreen`), `rangeChip` (`InvestScreen`), `stripItem`
  (`InsightsScreen`); pinned by `tests/tapTargets.test.mjs`.
- **No focus ring for a tap; a ring for a keyboard.** `ui/Text.tsx` must not set
  `outlineStyle` (an inline style beats any stylesheet). The ring lives in
  `public/index.html`, gated on `html[data-kbd]` — set by Tab/arrows, cleared by
  any pointer press. `:focus-visible` alone is not enough: a clicked text input
  matches it, which is exactly the box the product owner asked to remove.
- **Money is a figure, and figures are wrapped.** Every amount goes through
  `figure()` and every rendered figure through `Figure`/`MaybeHidden`; charts
  count. A new money string as plain text silently escapes the privacy blur.
- **Colour is never the only signal.** A gain is `+£12.40` in green, not a green
  number; a budget that is over says so.
- **Motion is a hint.** Every animation drops under `useReducedMotion`; none
  delays a readable figure or blocks a tap.
- **Text comes from `ui/Text.tsx`.** RN has no font inheritance; importing `Text`
  from `react-native` renders Times New Roman.
- **`accessibilityRole` must exist in RN's native enum.** `role=` is the web-only
  escape hatch. `tests/a11y.test.mjs` scans for it — a web-only role crashes
  Android while the browser looks fine.
- **No third-party scripts, ever.** Each is an XSS foothold in a finance app.

## Order of work

1. **Map the app** — framework, route table, shared UI files, theme tokens, and
   the screen list with the file each lives in.
2. **Read `src/ui/*` first**, so a screen is judged by what actually renders.
3. **Walk the checklist** (`references/checklist.md`, 132 items) screen by screen,
   recording `file:line` as you go — never reconstruct line numbers afterwards.
4. **Measure what is a number**: targets and text sizes with
   `scripts/measure-targets.mjs`; contrast with the walker in the `allfold-verify`
   skill (`scripts/contrast.mjs`). Both need the preview on `:12000`.
5. **Write the report** (below). Stop and ask which fixes to make.

## The report

**a) One table** — `Priority | Screen | Item # | What's wrong | Evidence | Fix`.

- Evidence is `file:line`. The fix is one line.
- Only failures and UNSUREs, sorted HIGH first.
- Under the table, name in one line the screens that passed everything.

**b) Priority.** HIGH blocks the main action or locks someone out
(accessibility); MEDIUM adds friction; LOW is polish.

**c) MANUAL** — what code cannot judge: real tap comfort on a phone, how a
transition feels, contrast over an image. For each, say how to check it.

## References

Read only what the task needs; each file stands alone.

| File | Read it when |
|---|---|
| `references/rubric.md` | Scoring a screen, or deciding whether a finding is real |
| `references/checklist.md` | The full 132-item walk — the inventory |
| `references/accessibility.md` | Any a11y finding: contrast, targets, focus, roles, reduce motion |
| `references/patterns.md` | Judging interaction, state ownership, lists, sheets, performance |
| `references/materials.md` | Layering, translucency, "make it feel more Apple", or a request for glass |
| `references/worked-example.md` | Writing a report — the shape to copy |
| `scripts/measure-targets.mjs` | Every review: sweeps live targets and font sizes (the five tabs; a pushed screen needs its own pass) |

## Related skills

- **`allfold-verify`** — measures the *running* app and reports PASS/FAIL with
  live values (contrast walker, currency rules, empty-state round-trips). Use it
  to confirm a suspected problem with a number.
- **`allfold-ship-loop`** — takes an approved finding from `docs/reviews/` all the
  way to a merged PR.
