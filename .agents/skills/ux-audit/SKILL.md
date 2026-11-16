---
name: ux-audit
description: This skill should be used when the user asks to "do a UX audit", "UI audit", "usability review", "check the app against UX laws", "review the screens", "find UX problems", "audit the interface", "heuristic review", or wants a prioritised, evidence-based list of usability problems in the Allfold app (or any React Native / Expo app in this workspace). It maps the screens, checks each against a fixed 132-item UX checklist, and reports failures with file:line evidence and a one-line fix. It is read-only and never edits files until the user approves fixes.
---

# Auditing UX/UI

Produce a prioritised list of usability problems, each backed by a real
`file:line` in this repository. An item is never reported as passing without
evidence; when the code cannot answer the question, the item is **UNSURE** (with
the reason) or moved to a **MANUAL** list (with how to check it by hand). No
generic advice: every row points at a real file.

This skill is **read-only**. It reads files and runs read-only commands
(`ls`, `grep`, `git log`). It does not edit, install, commit or deploy anything
until the user approves fixes at the end — and then it applies them one at a
time, showing each diff.

## The rule that keeps this skill useful

**Derive everything from the repository; assert nothing about it.**

Do not carry a list of file paths, component names, hex values or line numbers
in this file. They move. Instead:

- **Find the screens by listing `src/screens/`** and reading `src/state/nav.tsx`
  and `src/ui/Root.tsx` — the route table and the render switch are the source of
  truth for what a screen is and where it lives.
- **Find the design tokens by reading `src/ui/theme.ts`** — never hard-code a
  colour or size. Read the token, then read what the token resolves to.
- **Follow imports into `src/ui/`** (`components.tsx`, `forms.tsx`, `shell.tsx`,
  `Text.tsx`) before judging any screen: a row, a button or a field is defined
  once and used everywhere, so the finding belongs to the shared component, not
  the screen that happened to render it.
- **State the rule, not the snapshot.** "Tap target ≥ 44pt (Apple) / 48dp
  (Android)" survives a redesign. "The chip is 30px" is a fact about one commit.

If the checklist asks about something the app does not have (no pricing page, no
cart, no sign-up), mark it **N/A** and move on — do not invent a finding to fill
the row.

## Order of work

1. **Map the app** (a few lines, see below). Everything after depends on this.
2. **Read the shared UI first** — `src/ui/*` — so a screen is judged by what
   actually renders, not by its own JSX alone.
3. **Walk every screen against every item** in `references/checklist.md`. Record
   file:line as you go; do not reconstruct line numbers from memory afterwards.
4. **Compile the report** in the exact shape the user asked for (see "The report").
5. **Stop and ask which fixes to make.** Do not touch a file before the user says
   yes.

## Step 1 — Map the app

Report, in a few lines:

- **Framework** — read `app/package.json`. (For Allfold: React Native + Expo,
  compiled to web; there is no router library.)
- **Routes/screens** — where they are defined and how navigation works
  (`src/state/nav.tsx` holds the tab and stack state; `src/ui/Root.tsx` maps a
  route to a component).
- **Design system** — the shared component files under `src/ui/`.
- **Theme tokens** — `src/ui/theme.ts` and its provider.

Then list the **main screens** with the file each lives in: home/landing,
sign-up/onboarding, the core feature screens, pricing, checkout, settings. If
there are more than 15, pick the 15 people use most and say which you skipped.

## Step 2 — Check every screen against every item

The checklist is `references/checklist.md`: 132 items in three parts (UX laws;
more laws and principles; checklists for onboarding, forms, buttons, navigation,
feedback, empty states, errors, mobile, accessibility, typography, copy, trust).

For each item on each screen:

- **Read the actual component and its styles**, then follow the import into the
  shared component. A `Button` that renders from `src/ui/forms.tsx` is judged
  there, once, not per call site.
- **Cite the file and line** the answer is based on. One line of evidence per
  row. Use `grep -n` to get real line numbers rather than guessing.
- **Mark N/A** where the item cannot apply (no form on this screen, no pricing).
- **Say UNSURE and why** when the code cannot settle it — for example, contrast
  on a translucent foreground over a brand fill is a measurement, not a read.

## The report

Produce, in this order:

**a) One table**, columns: `Priority | Screen | Item # | What's wrong | Evidence |
Suggested fix`.

- **Evidence** is `file:line`.
- **The fix is one line.**
- List **only items that fail or are UNSURE**, sorted **HIGH first**.
- Under the table, name the screens that passed everything, in one line.

**b) Priority.**

- **HIGH** — slows down or blocks the main action on a key screen (onboarding,
  the core feature, checkout) or locks someone out (accessibility).
- **MEDIUM** — adds friction somewhere else.
- **LOW** — polish.

**c) MANUAL** — the things code cannot judge: real tap sizes on a phone, real
load times, contrast on images, how a screen feels. For each, say how the user
should check it.

Then **stop and ask which fixes to make.** When the user approves, fix them one
at a time and show each diff.

## Judging the items that need care

Most items are answered by reading the code. A few need a specific move, and
getting them wrong produces a false pass or a false finding:

- **Contrast (112):** a token's own comment may claim a ratio. Do not trust it
  and do not trust a hex written in the code — read the token, resolve it
  against the surface it is actually drawn on, and if the surface is a fill or a
  gradient, mark it MANUAL. Translucent foregrounds (`rgba(255,255,255,.8)`) over
  a coloured fill are always MANUAL.
- **Tap targets (113):** compute from the style, not the intent. A chip is its
  `paddingVertical` doubled plus the text's line height; a link with only
  `hitSlop` is smaller than it looks. 44×44pt is the floor.
- **Focus (114):** grep for the browser outline being removed. If it is removed
  and only `TextInput` draws a replacement, every Pressable-based control
  (buttons, chips, tabs, rows) fails. Confirm by grepping the input wrapper.
- **Back (89):** grep for `history`, `popstate`, `BackHandler`. A hand-rolled
  stack with none of them cannot respond to the browser or hardware back.
- **Autofill (80):** grep for `autoComplete` / `textContentType`. Absence is the
  finding.
- **Keyboard types (79):** grep `keyboardType`. A date or phone field taking free
  text is the finding.
- **Colour alone (117):** a status carried only by a coloured dot or a green/red
  figure with no sign or label fails.
- **Body size (118) / line height (120):** read the type ramp token for body, and
  check whether body/row styles set `lineHeight`. RN's default is tight (~1.2),
  not ~1.5.
- **Empty states (97-101):** a bare "No X yet." with no action fails 98; a good
  empty state names what will appear and offers one way to fill it.
- **Errors (102-105):** an error shown in a single banner far from the field
  fails 104; one that does not say how to fix it fails 103.
- **Duplicate / equal buttons (4):** two identical-looking controls at the same
  level, or a hardcoded `on={false}`, is the finding.
- **Pricing and trust (7, 8, 128-132):** N/A unless the app actually has a
  pricing, trial or checkout surface. Do not manufacture one.

## Additional resources

### Reference files

- **`references/checklist.md`** — the full 132-item checklist, verbatim, with the
  part headings. This is the inventory every screen is walked against.
- **`references/worked-example.md`** — the first Allfold audit (2026-11-15): the
  screen map, the findings table, and the pass line, as a shape to copy. Read it
  before writing a report so the format matches.

### Related skills

- **`allfold-verify`** — measures a *running* app (contrast, currency rules,
  empty-state round-trips) with PASS/FAIL and live values. This skill reads
  *source* and produces a prioritised problem list. Use `allfold-verify` to
  confirm a suspected problem with a measured number; use this skill to find the
  problems in the first place.
