---
name: allfold-ship-loop
description: This skill should be used when the user asks to "ship a finding", "run the loop", "implement the review findings", "take a finding to a PR", "run the ship loop", "code review and fix", "work the review queue", or wants a review finding in docs/reviews/ implemented, conflict-checked, tested against the prompt, and prepared as a PR. It is the loop that turns a team's findings into a branch.
---

# The Allfold ship loop

Turn a finding into a branch that is ready for Jeremy to review. The order below
is fixed, and the order is most of the value.

```
findings (docs/reviews/<team>.md)
        │
        ▼
[1] engineering-lead takes the build lock, creates a branch
        │
        ▼
[2] implement  ◄──────────────────────────┐
        │                                 │
        ▼                                 │
[3] code review — merge conflicts vs main │
        │                                 │
    conflict? ──yes──► alert ──► fix ─────┤
        │no                               │
        ▼                                 │
[4] test against the prompt               │
    (npm test, typecheck, allfold-verify) │
        │                                 │
        ▼                                 │
[4b] security gate — only if the diff    │
     touched csv/backup/import, a new    │
     script, or user-supplied input      │
        │                                 │
    finding? ──yes──► alert ──► fix ──────┤
        │no                               │
        ▼                                 │
[5] PR
```

**Never reorder [3] and [4].** Reviewing for conflicts *before* running tests
catches a bad merge while the context is still fresh, rather than after a
confusing test failure that was really a conflict.

## Derive everything; assert nothing

Like `allfold-verify`, this skill goes stale the moment it names things that
change. So:

- **Read commands from `app/package.json`**, not from this file.
- **Read paths from the filesystem**, not from memory.
- **Read the gate thresholds from `AGENTS.md`**, not from here.
- If something named below is missing, that is a **STALE SKILL** finding — report
  it and fix this file.

## [1] Take the build lock

`app/dist/` is **one shared directory** served on port 12000 for every viewer.
`build:web` overwrites it. Two teams building at once overwrite each other and the
second sees a bundle it did not produce.

- Take the lock before building anything.
- **Build the preview from the merged trunk — `main` — never a feature branch.**
  `main` is the PR merge target, so it is the tree that contains everyone's work.
  Building from a feature branch has already silently removed a button another
  team was showing.
- Release the lock at step 5.

Create the branch from **`origin/main`**, not the local `main` — the local one can
be stale, and a branch cut from it has a base that predates recent work.

```bash
git fetch && git switch -c <branch> origin/main
```

## [2] Implement

Send the work to the right implementer rather than doing it all in one context:

- `backend-dev` — `app/src/logic/`, `app/src/state/`, `app/src/data/`,
  `app/tests/`.
- `mobile-dev` — `app/src/screens/`, `app/src/ui/`, `.native.ts`, Expo config.

Before touching code, **restate the finding as a falsifiable claim**. A finding
you cannot state as a claim is not ready to implement — send it back to the team
that wrote it.

## [3] Code review — merge conflicts against main

Check the merge before you check the behaviour:

```bash
git fetch origin main
git merge --no-commit --no-ff origin/main
git merge --abort
```

A conflict means another change touched the same lines. **Alert, then fix** —
do not proceed on a merge you have not resolved. Also review for the project's
standing rules (`AGENTS.md`): rules enforced in `logic/` and not only in a screen,
no dead code, no third-party scripts, no committed secrets.

## [4] Test against the prompt

This is the check most likely to be done badly. It is **not** "do the tests
pass". It is:

1. **Restate** the finding as a falsifiable claim.
2. **Name the evidence** that would show it true — a test, a measured value, a
   Playwright assertion.
3. **Produce that evidence**, or report **UNVERIFIED** with the reason.

Run the gates from `app/`. Read the exact commands and thresholds from
`AGENTS.md` and `app/package.json`; at the time of writing they are tests,
typecheck, the dead-code check, and the `allfold-verify` checks.

`allfold-verify` defines PASS / FAIL / UNVERIFIED and the measured-value rule.
Reuse it rather than inventing a second vocabulary. Delegate the run to
`qa-engineer` and let `test-author` add the missing test.

**A green suite is not evidence that the prompt was satisfied.** If the prompt
asked for a behaviour and no test covers it, that is a finding even though
everything passes.

### The security gate — conditional, but blocking

Security is not a standing gate: run on every change it becomes noise and gets
skipped. It is **mandatory when triggered, and silent otherwise.**

**Triggered when the diff touches any of:**

- `app/src/logic/csv.ts`, `app/src/logic/backup.ts`, `app/src/logic/import.ts`
- a new `<script>`, a CDN import, or an inline handler
- anything that writes a file the user opens elsewhere, or parses input the user
  supplies

**When triggered**, `security-reviewer` must run and its finding must appear in
the report. Until then the loop reports **UNVERIFIED — security surface
touched**, never PASS. A green suite is not a security result: `csvCell` passes
every gate today while letting a leading `=` through, because the tests cover
round-tripping and not Excel's formula parser.

**When not triggered**, say so in the report — "security surface not touched" —
so the omission reads as a decision rather than an oversight.

## [5] Prepare the PR

- Confirm the gates are green and the evidence is in hand.
- Release the build lock.
- Rebuild the preview **from the merged trunk (`main`)** if the preview needs the
  change.
- Report: the claim, the evidence, the gate results, the **security gate outcome
  (the finding, or "security surface not touched")**, and the branch name.

**Do not open the PR.** Pushing and opening a PR is Jeremy's call; the loop ends
at a prepared branch and a report. Do not merge.

## Where findings come from

| Path | Holds |
|---|---|
| `docs/reviews/<team>-<date>.md` | Each team's findings |
| `FIX-QUEUE.md` | Decided but unbuilt changes |

A finding already in `FIX-QUEUE.md` is not new — work it rather than re-raising
it.

## Running the teams together

The full guide is §14 of
`docs/superpowers/specs/2026-11-13-allfold-agent-teams-design.md`. The parts that
bite if you skip them:

- **Invoke the four leads, not the twenty-one files.** A lead is the router; a
  specialist has no `task_tool_set` and is not an entry point.
- **A new conversation is required if any `.agents/agents/*.md` changed.** Agents
  are scanned once and never reloaded. This skill is not — edit it freely.
- **Reviewers run in parallel; builds do not.** Only `backend-dev` and
  `mobile-dev` write app code, and only one build at a time, because `app/dist/`
  is shared.
- **Readers only report.** If a reviewer edited `app/`, that is a setup bug — the
  independence of the check is the point.
- **The security gate is conditional but blocking.** It runs when the diff
  touches `csv.ts`/`backup.ts`/`import.ts`, adds a script, or parses user input.
  Skipped silently on everything else; never skipped on those.
- **Do not open the PR.** The loop ends at a prepared branch and a report.
