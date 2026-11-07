---
name: allfold-verify
description: This skill should be used when the user asks to "verify the Allfold app", "run the Allfold checks", "check the fixes landed", "post-fix verification", "audit Allfold", "check Allfold contrast", "regression sweep Allfold", or wants pass/fail evidence that Allfold features, accessibility, or correctness still hold. It drives the running web build and reports PASS/FAIL/UNVERIFIED per check with measured values.
---

# Verifying Allfold

Produce evidence, not opinions. Every check reports one of **PASS** (with the
measured value), **FAIL** (with the measured value and the threshold missed), or
**UNVERIFIED** (with the reason). Never claim a fix works when it could not be
measured.

This skill verifies a **running app**. It is a measuring procedure, not an audit
of source code, and not a feature-development task.

## The rule that keeps this skill useful

**Derive everything from the repository; assert nothing about it.**

An earlier version of this checklist went stale within a day because it named
specific files, bundle module numbers and hex values that then changed. Do not
repeat that. For every check:

- **Read commands from `app/package.json`**, not from this file. If `build:web`
  or `preview` is renamed, the repo is right and this file is wrong.
- **Read paths from the filesystem**, not from memory. Locate the served HTML
  and the bundle by listing the build output.
- **Measure values live** with `scripts/contrast.mjs` and `scripts/probe.mjs`.
  Never compare against a hex value written down here.
- **State the threshold, not the expected result.** "≥ 4.5:1" is a constant of
  WCAG and survives any redesign. "Was #98a2b3" is a fact about one afternoon.

If a check cannot find the thing it expects, that is a **STALE SKILL** finding,
not a pass and not a failure. Report it, then fix this file — see
"Self-maintenance" below.

## Order of work

Run the checks in this order. Item 0 must succeed before anything else is
trustworthy.

0. **Bring the app up** — see `references/running-the-app.md`.
1. **Inventory** — open `references/feature-checklist.md` and work down it. Every
   feature row is answered PASS / FAIL / UNVERIFIED. This is what stops a run
   from checking the same thing twice and missing the rest.
2. **Contrast** (`scripts/contrast.mjs`) — the highest-value check. It is one
   token edit in `src/ui/theme.ts` that clears roughly a dozen failures at once,
   so run it first if only one check is possible.
3. **Correctness** — the money rules. Run `scripts/currency-audit.mjs` first;
   these are the gate, polish is not.
4. **First-run and empty states.**
5. **Accessibility and semantics.**
6. **Build hygiene.**
7. **Regression sweep** — confirm the checks did not themselves break the app.

The detailed pass/fail definition of each numbered check lives in
`references/checks.md`. Read it before running them; the summary here is not
enough to judge a pass.

## Bringing the app up

The deployed preview is frequently 502. Do not wait on it. Build and serve
locally. The exact commands and the offline-font trap are in
`references/running-the-app.md`.

Two facts that are true of this app and shape every check:

- **The app gates rendering on font loading.** If the fonts fail to resolve, a
  correct app can still show nothing at all, which looks like a total failure.
  Resolve this before judging any other check. Confirm whether a timeout
  fallback exists; if the app cannot render without fonts, that is a real finding.
- **`localStorage` is the database.** Every check that needs a starting state
  seeds it by writing keys, then reloads. The keys are listed in
  `references/running-the-app.md`; if they are absent from the source, the skill
  is stale.

## How to drive the app

Use Playwright, not the interactive browser tool — the raised `+` button is
unreliable to hit through the browser tool. `playwright-core` is a devDependency;
run scripts from `app/` so Node resolves it, launch Chromium with
`executablePath: '/usr/lib/chromium/chromium'` and `--no-sandbox`.

Two interaction traps that make a correct app look broken:

- **Duplicate chip labels.** A "From" row and a "To account" row can carry
  identical labels, so `getByText(...).first()` silently clicks the wrong one.
  Anchor by position: compare `boundingBox().y` against the row label's position.
- **Screens behind a modal.** A pushed editor renders over the screen beneath
  it. Text from both is in the DOM; scope selectors to the modal when it matters.

`scripts/probe.mjs` is a starting harness that handles launch, seeding and
screenshots. Extend it rather than rewriting the boilerplate each time.

## Judging a check

A check passes only on a measured value. Specifically:

- **Contrast:** the computed ratio from `contrast.mjs`, against 4.5:1 for text
  under 24px (or under 18.66px bold) and 3.0:1 at or above. Ignore the hero
  gradient block in an automated walk — a naive walk reports ~1.08 for
  white-on-gradient, which is a false positive. Sample gradient pixels instead.
- **Currency labelling:** read the rendered symbol *and* the magnitude together.
  A figure is wrong when its symbol disagrees with the currency its number is
  in — for example a naira-scale number shown with a sterling sign. Checking
  either alone misses it.
- **One currency per wallet:** a wallet's total is an exact sum in its own
  currency, and every account inside it is that currency. Run
  `currency-audit.mjs` first, then confirm on a **user-created** wallet — the
  seeded `w_invest` id hides the id-prefix bug that breaks a user-made one. Two
  figures over the same wallet (a hero and a pie, say) must describe the same
  money in the same currency.
- **Empty states:** a valid but empty dataset must round-trip as empty. A
  re-seed that repopulates demo data is a failure. Distinguish "the validator
  rejected malformed data" (correct) from "the validator rejected an empty list"
  (the bug).
- **First run:** the app must not land on a screen where every section is empty
  with no way forward. Either onboarding creates the first wallet and account, or
  the first screen clearly offers to.

## Self-maintenance

After a run, spend one minute on this. It is what stops the skill going stale.

1. For each check, note whether it could still find what it expected.
2. If a path, key, command or component name moved, **update this skill in the
   same session** — that is part of the task, not a follow-up.
3. If a check passed only because it was already fixed, move it from
   `references/checks.md` into the "already closed" ledger at the bottom of that
   file, with the date. Re-checking closed items is cheap, so keep them in the
   run but stop treating them as open risks.
4. If a new class of bug was found, add a check for it, phrased as a rule rather
   than a snapshot.

Record findings in `references/findings.md`: a dated, newest-first list of what
was measured and what it was. Re-runs then diff against it instead of starting
from nothing.

## Additional resources

### Reference files

- **`references/checks.md`** — the full pass/fail definition of every check,
  plus the closed-items ledger. Read before running.
- **`references/feature-checklist.md`** — every behaviour the app claims, as a
  table of PASS/FAIL per feature, each pointing back to the rule in
  `checks.md`. This is the inventory the run works through; the checks file is
  the judgement. Read both.
- **`references/running-the-app.md`** — build, serve, seeding, selectors, and
  the offline-font trap.
- **`references/findings.md`** — dated record of past runs. Append, do not
  rewrite.

### Scripts

- **`scripts/contrast.mjs`** — walks every leaf text node in the live DOM,
  resolves the effective background, computes WCAG contrast, prints failures.
  Accepts `--url`, `--theme`.
- **`scripts/probe.mjs`** — Playwright harness: launch, seed storage, screenshot.
- **`scripts/currency-audit.mjs`** — the one-currency-per-wallet rules, run
  against the app's own logic (not the DOM). Loads the demo data, exercises the
  mutation layer, and prints PASS/FAIL per rule; exits non-zero on any failure.
  Run it as part of check 1b before the live pass — it is fast and catches the
  id-prefix and cross-currency bugs the demo data hides. Rules 6–8 cover the
  transfer destination: a walletless currency offers to create one, every offered
  destination is in the chosen currency, and both wallets of a two-wallet
  currency are listed. They run against `stressDemo()`.

## Demo data

Two datasets, both in `app/src/data/demo.ts`:

- **`demoData()`** — the seeded ledger the app opens on. Realistic, but it hides
  three things a rule can lean on by accident: its investment wallet is named
  `w_invest`, it has exactly one wallet per currency, and nothing keeps a currency
  without a wallet.
- **`stressDemo()`** — the same ledger with those three gaps closed: the
  investment wallet gets a generated id (`w_9f3a2c`), a second EUR wallet is
  added, and a second EUR account sits in it. Use it to test any rule about
  investment-wallet identity, per-currency wallet grouping, or transfer
  destinations. If a check only passes on `demoData()`, it is passing by luck.
