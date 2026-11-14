# Allfold — Agent Review Teams (design)

Date: 2026-11-13
Status: awaiting approval

## 1. Intent

Four sub-agent teams review the real app under `app/`, produce written findings,
and — for Engineering — implement the changes those findings call for. Each
team's work lands as its own pull request.

The why: Jeremy builds Allfold incrementally and reports what looks wrong. That
catches bugs he happens to notice. It does not catch the things he is not looking
for — a strategy that drifted, a screen that reads wrong, a native path that was
never exercised. Four independent lenses, each in its own context, look on
purpose rather than by accident.

The independent context is the point. A single agent told to "wear the UX, UI and
motion hats" produces one blended opinion. Three agents, none of which sees the
others' conclusions, produce three opinions that can disagree — and the
disagreement is the useful part.

## 2. Goals

- Four teams exist as file-based agents in `.agents/agents/`, committed.
- Each team can review `app/` and write findings to `docs/reviews/`.
- Engineering can implement findings, not just describe them.
- The implement-review-fix loop runs as one repeatable procedure, not prose
  repeated in five prompts.
- Each section's work can land as its own PR.

## 3. Non-goals

- Not a replacement for `allfold-verify`. That skill measures the running app and
  is good at it; this reuses it rather than duplicating it.
- Not CI. There is no `.github/` in this repo today and this design does not add
  one.
- Not an autonomous merge pipeline. Nothing is pushed or opened as a PR without
  Jeremy saying so.
- Not a redesign of Allfold. The teams critique; they do not re-litigate the
  locked decisions in `AGENTS.md`.

## 4. Anti-goals

- **A team that reports opinions as findings.** "The spacing feels cramped" is
  not actionable. Every finding names a file, a line or a measured value, and says
  what to change. `allfold-verify` already sets this bar: PASS/FAIL/UNVERIFIED
  with a measured value, never a claim that could not be measured.
- **Four teams all editing the same files at once.** `app/dist/` is one shared
  directory and `app/src/logic/` is the tested core. Parallel writers produce
  conflicts, not progress.
- **Findings that never get built.** A `docs/reviews/` file that nobody acts on is
  worse than no review, because it looks like progress.

## 5. Constraints

- **File-based agents only.** Single `.md` per agent, YAML frontmatter, per
  [the SDK spec](https://docs.openhands.dev/sdk/guides/agent-file-based).
  Filename must match the `name` field exactly.
- **Agents are scanned at conversation start, not hot-reloaded.** After the files
  land, a *new* conversation is needed before they can be invoked. This is why
  the work ends by returning to a fresh conversation rather than continuing in the
  one that built them.
- **No hardcoded hostname.** `AGENTS.md` currently carries
  `work-1-zimmrclfluiinzut…`, which does not match this workspace
  (`work-1-tyytypqruevvexil…`, and Jeremy named `work-1-rvldhmvaurewcnxv…`).
  No agent may bake a host in; they read the current one or serve locally.
- **£0 budget.** No paid services, no paid CI.
- **`node_modules` is not installed.** Anything that runs the app must install
  first. The loop does this once, not per team.
- **Stack is locked:** React Native + Expo + TypeScript, local SQLite,
  offline-first. Teams review within it.

## 6. Approaches considered

**A — Four flat agents.** One `.md` per team. Simplest to maintain, but "team"
becomes a fiction: one context, one voice, so the UX and UI critiques blur
together. This is the mush the design exists to avoid. Rejected.

**B — Full lead + specialist tree.** A lead per team, specialists under each, ~12
files. Each specialist gets a narrow prompt, its own context, and only the tools
it needs. Strongest critiques because the lenses genuinely never see each other.
Chosen.

**C — Hybrid.** Flat for Strategy and Users, lead + specialists for Design and
Engineering. Fewer layers, but it drops the delegation structure for exactly the
two teams whose work is a single judgment call — and it means two different
mental models for how a "team" behaves.

**Chosen: B**, with one adjustment: **a lead is a router, not an extra reviewer.**
A lead's only job is to fan work out to its specialists and merge their findings
into one document. It does not add an opinion of its own. Without this, every
finding gets a redundant layer of commentary above it, and the tree costs more
context than it returns.

## 7. The roster

Twenty-one files, run as up to forty agents. Every one uses `model: inherit`.
The four leads are routers; `user-tester` is a single file invoked many times
with a different scenario each.

### Team 1 — Strategy (2 agents)

| Agent | Role | Tools |
|---|---|---|
| `strategy-lead` | Senior product developer. Reviews product direction, scope, priority, and whether what is built matches `docs/PRD.md` and the roadmap. Routes the documentation half to `release-notes-writer`. | `file_editor`, `terminal`, `task_tool_set` |
| `release-notes-writer` | Closes the gap between what the docs claim and what the code does — `FIX-QUEUE.md`, `AGENTS.md`, `README.md`, `docs/`. Documentation only. | `file_editor`, `terminal` |

**Settled: the product lens stays single.** You said a senior product developer
with a Strategy Team but did not name members; you have now confirmed the
*judgment* role stays one. `release-notes-writer` is not a second product voice —
it owns a documentation task, not an opinion, so it does not split the lens. If
you later want product judgment itself split, name the roles and I will add them.

### Team 2 — Design (6 agents)

| Agent | Role | Tools |
|---|---|---|
| `design-lead` | Router. Fans the review out, merges findings. No opinion of its own. | `file_editor`, `terminal`, `task_tool_set` |
| `ux-designer` | Flows, information architecture, empty and error states, first-run, whether a screen answers the question the user arrived with. | `file_editor`, `terminal` |
| `ui-designer` | Tokens, contrast, typography, density, hierarchy. Measured, not felt. | `file_editor`, `terminal` |
| `motion-designer` | `ui/motion.tsx` — timing, easing, what animates and what should not. | `file_editor`, `terminal` |
| `a11y-reviewer` | Roles, labels, focus order, and reduced-motion paths. The measured half of accessibility, where `ui-designer` measures only contrast. | `file_editor`, `terminal` |
| `copy-editor` | Every user-facing string: labels, tone, capitalisation, article agreement. | `file_editor`, `terminal` |

The design of record is `docs/UI-UX-BRIEF.md` and `prototype/`. Where the app and
the brief disagree, the brief wins — that is already the project's rule, and the
`ui-designer` is the agent that enforces it.

**Vision: automatic, not declared.** I first wrote `inspect_image_with_vision`
into the frontmatter above and that is **wrong** — it would break the agent at
load. `registry.py` validates every name in `tools:` against
`list_registered_tools()`, and that set holds only tools that called
`register_tool()`. The SDK's builtins never do: `builtins/__init__.py` has no
`register_tool` call at all. `inspect_image_with_vision` is therefore *not* a
registered tool name and raises `ValueError: Tool 'inspect_image_with_vision'
not registered`.

It attaches itself instead, in `Agent._initialize` — automatically, when the
agent's own model is not vision-capable and a vision-capable profile exists:

```python
if (not self.llm.vision_is_active()
        and VisionInspectTool.__name__ not in default_tool_names
        and has_vision_profile_available()):
    default_tool_names.append(VisionInspectTool.__name__)
```

So the design team gets vision for free, with no frontmatter, **on the
condition that the agent's own model is not vision-capable**. If the lead runs
on a vision model the tool is not attached — the model sees images directly and
needs no helper. Either way the team can look at a screen; only the mechanism
differs. Nothing to declare, and nothing to break.

The profiles in this workspace are `Default` (deepseek-v4.1-flash),
`anthropic_claude-haiku-5-5`, `-sonnet-5-5`, `-opus-5-5`. `deepseek-v4.1-flash`
is listed in the SDK's model-feature table with `supports_vision: True`, and the
claude profiles resolve through litellm's `supports_vision`, so
`has_vision_profile_available()` is true and a vision path exists. If a call
fails anyway the agents treat it as **UNVERIFIED**, not as a finding.

### Team 3 — Engineering (11 agents)

| Agent | Role | Tools |
|---|---|---|
| `engineering-lead` | Router, and the one that holds the branch and runs the loop. | `file_editor`, `terminal`, `task_tool_set` |
| `architect` | Tech lead. Module boundaries, the `logic/` vs screen split, the storage seam, whether a change belongs where it was put. Reviews; does not implement. | `file_editor`, `terminal` |
| `mobile-dev` | The native path — `.native.ts` files, SQLite, background tasks, Expo config. Implements. | `file_editor`, `terminal` |
| `backend-dev` | The pure logic and data layer — `src/logic/`, the store, persistence, import/export. Implements. | `file_editor`, `terminal` |
| `qa-engineer` | Tests, and the `allfold-verify` run. Owns the prompt-conformance check. | `file_editor`, `terminal` |
| `devops-engineer` | Build, serve, the shared `dist/` and its serialization, dependency install. | `file_editor`, `terminal` |
| `perf-reviewer` | Re-measures the known freeze class under CPU throttle. Owns the DOM-node and time budgets. | `file_editor`, `terminal` |
| `data-integrity-reviewer` | The storage seam, `allfold.data.v1`, `parseStored`/`toStored`, and whether a shape change breaks old data. | `file_editor`, `terminal` |
| `security-reviewer` | CSV injection, the plaintext backup, and the never-commit-secrets rule. **Gates the loop** (§8) when a diff touches `csv.ts`/`backup.ts`/`import.ts`, adds a script, or parses user input. | `file_editor`, `terminal` |
| `test-author` | Writes the missing test for a fix. `qa-engineer` runs the suite; this role adds to it. | `file_editor`, `terminal` |
| `platform-reviewer` | The `.native.ts` split and the web-vs-device divergence. | `file_editor`, `terminal` |

The `architect` reviews rather than implements on purpose: the agent that decides
where code belongs should not be the one that benefits from putting it there.

### Team 4 — Users (21 agents: 1 lead + 20 testers)

| Agent | Role | Tools |
|---|---|---|
| `users-lead` | Router. Hands each tester a distinct scenario, collects the reports, dedupes. | `file_editor`, `terminal`, `task_tool_set` |
| `user-tester` (×20) | Drives the real app in Chromium with Playwright and reports what a first-time user hits. | `file_editor`, `terminal` |

**This agent tests the app; it does not roleplay a persona.** N personas writing
plausible feedback produce confident fiction — nothing to verify. A tester that
actually clicks through Allfold, seeds a state, and reports what happened produces
findings with evidence behind them. `playwright-core` is already a devDependency,
and `allfold-verify`'s `scripts/probe.mjs` already handles launch and seeding.

**Twenty testers are only worth twenty if they differ.** Twenty copies of the
same walkthrough cost twenty times as much and find the same thing once. So the
lead assigns each tester a distinct axis, and the axis is the unit of value:

- **By seed state** — empty ledger; one account; 3,000 rows; multi-currency;
  a holding mid-deposit; a loan past maturity.
- **By entry point** — first run and onboarding; import a CSV; the invoice
  editor; Settings → DATA; a deep link straight into a holding.
- **By task** — add a trade; reconcile interest; export a report; switch theme;
  recover from a malformed import.

A tester that finds nothing files a **no-finding** line naming the scenario it
covered. Twenty "all fine" lines for twenty distinct scenarios is a real result;
one "all fine" for one scenario repeated twenty times is not.

They are read-only against the app and each drives its own browser context, so
they can run in parallel — the lead issues several `task_tool_set` calls in one
turn. **Parallelism is not a frontmatter field:** `tool_concurrency_limit` exists
on `Agent` but is not in `AgentDefinition`'s `KNOWN_FIELDS`, and an unknown
frontmatter key is silently filed under `metadata` rather than rejected, so
writing it in the `.md` would do nothing. The cap belongs on the *conversation*
that invokes the team. Failing that, the lead runs them in small batches — the
app is served from one port and a browser per tester is not free.

The two traps documented in `allfold-verify` apply directly and must be carried
into this agent's prompt: duplicate chip labels ("From" and "To account" can carry
the same label, so `.first()` clicks the wrong one), and screens behind a modal
(both are in the DOM, so selectors must be scoped).

### Roles on the bench

**Settled.** Eight of these were promoted into the teams above on 2026-11-13:
`a11y-reviewer`, `copy-editor` (Design); `perf-reviewer`,
`data-integrity-reviewer`, `security-reviewer`, `test-author`,
`platform-reviewer` (Engineering); `release-notes-writer` (Strategy). The table
below is kept as the record of why each exists and what it costs.

**`finance-domain-reviewer` was declined.** It reasons about arithmetic rather
than measuring it, so its findings would need a verification step the design does
not have — the one candidate that could produce confident wrong answers about
money. Revisit only with a way to check its output.

The rule that decided the rest: **a candidate earns a file only if it owns a bug
class no existing lens can see.** A second reviewer for the same lens
(`layout-reviewer` beside `ui-designer`) is the mush §6 approach A was rejected
for, and costs a context to say the same thing twice.

| Candidate | Team | Grounded in | The gap it closes | Cost |
|---|---|---|---|---|
| `a11y-reviewer` | Design | `ui/a11y.ts`, `prefers-reduced-motion`, 154 `accessibility*` props across 18 files (88 of them in `screens/`) | `ui-designer` measures contrast; nobody audits roles, labels, focus order, or reduced-motion paths | Low — one pass, measurable |
| `perf-reviewer` | Engineering | `CappedList`, `tests/scrollTaps.test.mjs`, the documented 30k-node / 6.5s freeze | The freeze bug class is known and recurring; no role owns re-measuring it | Medium — needs a browser + CPU throttle |
| `data-integrity-reviewer` | Engineering | `logic/storage.ts` seam, `allfold.data.v1`, `parseStored`/`toStored`, `backup.ts` format version | A storage-shape change that breaks old data is invisible to every other lens | Medium — needs fixture data |
| `finance-domain-reviewer` | Strategy | `logic/interest.ts` (cost basis, `ytdInterest`), `money.ts` rounding, `BIG`/`HERO_ROOM` | `strategy-lead` judges scope and priority, not whether the *arithmetic* is right | **Declined** — reasons, does not measure |
| `copy-editor` | Design | `logic/text.ts` (`capitalise`), `currencies.ts` (`articleFor` → "a"/"an") | Labels and tone are reviewed by nobody; there is no i18n file to lint | Low — pure string pass |
| `security-reviewer` | Engineering | `logic/csv.ts` (`csvBytes` neutralises a formula; `csvCell` is format only), `backup.ts` ("Encryption is not here yet"), the "never commit secrets" rule | A finance app with a plaintext backup and CSV export has a real surface nobody owns | Medium — narrow, specific |
| `test-author` | Engineering | `app/tests/*.test.mjs` (30 suites, `node --test`) | `qa-engineer` runs the suite; nothing writes the missing test for a fix | Low — follows an existing pattern |
| `platform-reviewer` | Engineering | `.native.ts` split (`ratesRuntime.native.ts`), `Platform.OS` in `shell.tsx`, SQLite-vs-localStorage seam | Web passes, device breaks — the split is the app's most likely silent divergence | Medium — no device to run on |
| `release-notes-writer` | Strategy | `FIX-QUEUE.md` (doc-vs-code drift), `AGENTS.md`, `README.md` | The queue already tracks where docs outran code; nobody owns closing that gap | Low — reading and writing |

Splitting Strategy stays off the table (settled single). The one split still worth
considering is `qa-engineer` into `qa-engineer` (runs the suite) and `test-author`
(writes the missing test) — but that is a split of an existing role, not a new
lens, so it only pays off if QA starts writing tests often.

## 8. The loop

Your words: *code review for merge conflicts → test the code against the prompt →
pass, done; fail, alert, find the bug, fix it, go round again.*

This becomes a skill: **`.agents/skills/allfold-ship-loop/`**, beside
`allfold-verify`.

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

Two things this fixes that prose in five prompts would not:

- **The order is fixed.** Reviewing for conflicts *before* running tests means a
  conflict is caught while the context is still fresh, rather than after a
  confusing test failure that was really a bad merge.
- **The build lock is in one place.** `app/dist/` is a single shared directory
  served on port 12000. Two teams building at once overwrite each other and the
  second sees a bundle it did not produce. The lock is taken in step 1 and
  released at step 5.

### "Tested against the prompt"

This is the check most likely to be done badly, so it is defined precisely. It is
not "do the tests pass". It is:

1. Restate the finding being implemented as a falsifiable claim.
2. Name the evidence that would show it is true — a test, a measured value, a
   Playwright assertion.
3. Produce that evidence, or report **UNVERIFIED** with the reason.

`allfold-verify` already defines PASS / FAIL / UNVERIFIED and the measured-value
rule. The loop reuses it rather than restating it.

### The security gate

Security is the one gate that cannot be standing, and cannot be absent. Run on
every change it becomes noise and gets skipped; left to judgement it gets
skipped too. So it is **conditional but blocking**: mandatory when triggered,
silent otherwise, and the report always says which.

**Triggered by:** `logic/csv.ts`, `logic/backup.ts`, `logic/import.ts`, a new
`<script>` or CDN import, or anything that writes a file the user opens
elsewhere or parses input the user supplies.

**When triggered**, `security-reviewer` runs and its finding appears in the
report; until it does, the loop reports **UNVERIFIED — security surface
touched**, never PASS. **When not triggered**, the report says "security surface
not touched", so the omission reads as a decision rather than an oversight.

The trigger is path-based rather than judgement-based because the exposure was
already known and already documented: `backup.ts` writes plain JSON by its own
admission, and `csvCell` let a leading `=` through. A gate that waits for someone
to *notice* will not fire on the change that matters — the one that edits
accepted code without reading its history.

**The CSV injection this gate was built for is fixed** (`logic/csv.ts`, in the
same change that added the gate). `csvBytes` — the only path a spreadsheet opens
— now prefixes a cell that begins `=`, `+`, `-`, `@` or a tab with an
apostrophe, the spreadsheet's own "this is text" marker. `csvText` is deliberately
left alone: it is the exact inverse of `parseCsv`, and the round-trip tests depend
on it being exact. Numbers are untouched, so a negative `amount` stays a value
rather than becoming the text `'-5`.

## 9. Artifacts

| Path | Holds | Tracked |
|---|---|---|
| `.agents/agents/<name>.md` | The twenty-one agent files | yes |
| `.agents/skills/allfold-ship-loop/SKILL.md` | The loop above | yes |
| `docs/reviews/<team>-<date>.md` | Each team's findings | yes |
| `docs/superpowers/specs/` | This design | yes |

`.gitignore` ignores `.openhands/` and the three vendored skill directories under
`.agents/skills/`. Neither affects these paths.

Findings are committed because they are the artifact Engineering implements from,
and because a review that only exists in a conversation is lost the moment the
conversation ends.

## 10. Security and confirmation

Every agent that only reads — Strategy, all Design, Users, `architect`,
`qa-engineer` — takes `permission_mode: never_confirm`. They cannot change
anything, so a confirmation prompt is friction with nothing behind it.

The implementing agents (`mobile-dev`, `backend-dev`, `devops-engineer`,
`engineering-lead`) also take `never_confirm`, because your loop runs unattended
until it passes and a mid-loop approval prompt stops it dead. **This is the
security-relevant choice in this design** and it deserves to be explicit:

- It lets those agents edit and run code without asking.
- It does not let anything leave the machine. Pushing, opening a PR, and merging
  all remain gated on Jeremy asking.
- Sub-agents inherit their lead's policy (see §11), so the specialists are
  covered without repeating the field in every file.

**Settled: `never_confirm` everywhere. The confirm is left as is.** You asked for
"never_confirm but only confirm for very risky". I checked what `confirm_risky`
actually does, and out of the box it is **the opposite of what you asked for** —
it confirms *everything*. In `agent.py`, when no analyzer is configured:

```python
if state.security_analyzer is None:
    return [risk.SecurityRisk.UNKNOWN] * len(action_events), None
```

`ConfirmRisky` defaults to `confirm_unknown: bool = True`, so every action
returns UNKNOWN → every action confirms. `security_analyzer` defaults to `None`
and only gets set if something calls `set_security_analyzer`, which the
file-based path never does. So `confirm_risky` today is `always_confirm` with
extra steps: the loop dies on its first terminal command.

**And it is worse for sub-agents, which is the deciding fact.** `TaskManager`
propagates the *confirmation policy* to a sub-conversation
(`_set_confirmation_policy`) but **never the analyzer** — `_get_conversation`
does not pass one, and `security_analyzer` defaults to `None`. So a specialist
would get `confirm_risky` with no analyzer at all: UNKNOWN → confirm → and
nothing in a headless run can answer. A team running under it would not slow
down, it would **stop dead on its first action.**

Making `confirm_risky` work would mean configuring a real analyzer *and*
patching the sub-conversation path to inherit it — plumbing this design does not
own. That is a lot of risk for a prompt nobody is present to answer.

So: `never_confirm` everywhere, and the risk story stays where it already is:

- The implementers edit and run code without asking. That is the real cost, and
  it is unchanged from the original design.
- Nothing leaves the machine. Push, PR, and merge all remain gated on Jeremy.
- Sub-agents inherit their lead's policy (§11), so the specialists are covered
  without repeating the field in every file.

**One improvement that is free and worth taking:** the deterministic
`defense_in_depth` analyzer can be added *without* changing the policy. It logs
and classifies every action — rails for fetch-to-exec, raw-disk-op,
catastrophic-delete — so you get a risk record in the transcript and no prompt.
`never_confirm` means nothing blocks, so there is no hang. This is recorded as a
follow-up, not part of the build.

This is a finance app with no third-party scripts and a "never commit secrets"
rule. If you would rather the implementers ask first, say so and the loop becomes
interactive instead of unattended.

## 11. Left to the builder

Two things I had flagged as risks are now **resolved** by reading the SDK source
(`OpenHands/software-agent-sdk`). Recorded here so nobody re-opens them:

- **The delegation tool name is `task_tool_set`.** Not `task`. It comes from
  `SUB_AGENT_TOOL_NAME` in `openhands/sdk/tool/defaults.py`, and
  `TaskToolSet.name` resolves to that string. The `subagent_type` parameter
  defaults to `"general-purpose"`, not `"default"` as the docs page claims.
- **A file-based agent can delegate.** `_tool_names()` in
  `openhands/sdk/subagent/scope.py` reads `agent.tools` for an `AgentDefinition`,
  so a `.md` agent that lists `task_tool_set` carries the tool. The lead-as-router
  design holds; the fallback below is not needed.
- **Vision attaches itself.** `inspect_image_with_vision` must *not* be written
  into `tools:` — it is a builtin, builtins never call `register_tool()`, and the
  loader rejects unregistered names. `Agent._initialize` adds it automatically
  when the agent's own model is not vision-capable and a vision profile exists.
  So the Design team gets vision for free and the frontmatter stays clean.
- **The confirmation policy *is* inherited by sub-agents.** `TaskManager`
  applies `factory.definition.get_confirmation_policy()`, falling back to the
  parent conversation's policy when the definition's `permission_mode` is None.
  So `permission_mode: never_confirm` on a lead covers its specialists, and
  omitting it inherits the orchestrator's. Both work; be explicit to be safe.

Still open:

- **A load-time trap on `tools:`.** `registry.py` validates every name in a
  `.md` agent's `tools:` list against the *registered* tools and raises
  `ValueError: Tool 'task_tool_set' not registered` otherwise. The task tool
  registers itself on import (`register_tool(TaskToolSet.name, TaskToolSet)` at
  the bottom of `tools/task/definition.py`), and the same is true of `terminal`,
  `file_editor` and `task_tracker`. So the four names the design uses are safe.
  This is exactly the trap the vision builtin falls into: builtins are *not*
  registered, plugin/tool-set tools *are*. The rule is "name a tool that called
  `register_tool()`, never a builtin class".
- **Sub-agents inherit the parent's MCP servers and cannot declare their own** —
  a declared set is dropped with a log line. Relevant only if a team ever wants
  one; none does today.
- **Editing an agent file needs a NEW conversation — this one cannot be hot-reloaded.**
  You asked whether it can. It cannot, and the reason is structural:
  `_agent_factories` is a **module-level dict** (`subagent/registry.py`), and
  `register_agent_if_absent` **returns False and silently skips** a name that is
  already registered. So a file edited mid-conversation never takes effect, and
  there is no unregister/reload API — the only reset is
  `_reset_registry_for_tests()`, which is test-only. Compounding it,
  `LocalConversation._ensure_agent_ready()` is guarded by a one-time
  `self._agent_ready` flag, so agents are discovered exactly once per
  conversation. Two consequences for the loop: the build must finish before the
  conversation that uses the teams starts, and any tweak to a team file means
  starting a fresh conversation. **A skill is different** — `allfold-ship-loop`
  is read on demand, so iterate on that freely in the same conversation.
- **A frontmatter key that isn't real is silently ignored.** `KNOWN_FIELDS` in
  `subagent/schema.py` is the complete list: `name`, `description`, `model`,
  `color`, `tools`, `skills`, `max_iteration_per_run`, `max_budget_per_run`,
  `hooks`, `profile_store_dir`, `mcp_config`, `mcp_servers`, `permission_mode`,
  `condenser`. Anything else is filed under `metadata` rather than rejected — so
  `tool_concurrency_limit: 4` in a `.md` looks right, parses fine, and does
  nothing. Concurrency is set on the `Agent`/conversation, not the definition.
- **Where the build lock lives.** A lockfile under `app/`, or a rule the lead
  follows. A lockfile is real enforcement; a rule is a convention. Prefer the
  lockfile.
- **How a team's findings become a branch.** One branch per team per round, named
  for the team, is the obvious reading of "that section gets a PR". Confirm the
  naming.
- **Whether `qa-engineer` or the loop owns the conformance check.** The design
  says the skill owns the procedure and `qa-engineer` executes it.

## 12. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| A `.md` agent cannot delegate | The lead layer does nothing | Resolved: the SDK reads `tools` off an `AgentDefinition`, so it can |
| Naming an unregistered tool in `tools:` | Agent silently skipped at load | Only `terminal`, `file_editor`, `task_tracker`, `task_tool_set` — all call `register_tool()`. Never a builtin (§11) |
| Twenty-one files drift apart | Agents contradict each other | Shared skill for the loop; `AGENTS.md` stays the source of locked decisions |
| Two teams build at once | Shared `dist/` clobbered | Build lock in step 1 of the loop |
| Design findings are unmeasurable | Opinions presented as findings | Measured-value rule from `allfold-verify`; §4 anti-goal. Vision is a second check, not a substitute |
| No vision profile configured | `inspect_image_with_vision` absent | Teams fall back to tokens, ratios and DOM; failures are UNVERIFIED, not findings |
| A team file is edited mid-run | The edit silently does nothing | Registration is module-level and first-wins; rebuild means a new conversation (§11) |
| Cost | Forty agents, each a full context | Leads route rather than review; specialists are narrow; 20 testers share one file and run only when invoked |
| Findings pile up unbuilt | Reviews look like progress | `docs/reviews/` entries are the loop's input, and the loop ends in a PR |

## 13. Success criteria

- A new conversation can invoke each of the four teams by name.
- Each team writes a findings file that names files and measured values, and a
  developer could act on it without asking what was meant.
- Engineering can take a finding to a passing PR without Jeremy re-explaining it.
- The loop terminates: it either passes or reports a specific, named failure. It
  does not spin.
- Nothing is pushed or opened as a PR without Jeremy asking.

## 14. Operating guide

How to run the four teams together. This is the part that is easy to get wrong:
the twenty-one files are not twenty-one things to invoke.

### The mental model

**You invoke four leads, not twenty-one agents.** A lead is a router and holds
`task_tool_set`; it fans work to its specialists and merges what comes back. The
specialists are not entry points — they have no `task_tool_set` precisely so they
cannot fan out further.

```
you ──► strategy-lead ──► release-notes-writer
    ├──► design-lead ────► ux, ui, motion, a11y, copy
    ├──► engineering-lead ► architect, mobile, backend, qa, devops,
    │                       perf, data-integrity, security, test-author, platform
    └──► users-lead ─────► user-tester ×20 (different scenario each)
```

### Start here: a new conversation is mandatory

**Agents are scanned once, at conversation start.** `_agent_factories` is a
module-level dict and `register_agent_if_absent` silently skips an
already-registered name, so a team file edited mid-conversation never takes
effect and there is no reload API. If you change any `.agents/agents/*.md`, start
a fresh conversation before expecting it to matter.

Skills are the opposite: `allfold-verify` and `allfold-ship-loop` are read on
demand, so iterate on those freely in the same conversation.

### The order of operations

The order matters because of who may write.

| Phase | Invoke | Writes? |
|---|---|---|
| 1. Frame | `strategy-lead` | no — findings only |
| 2. Critique | `design-lead`, `users-lead` | no — findings only |
| 3. Build | `engineering-lead` | yes — branch, code |
| 4. Verify | `allfold-ship-loop` | tests and a prepared branch |

**Phases 1–2 are safe to run in parallel; phase 3 is not.** Every reviewer is
read-only, so any number of them can run at once without conflicting. Only
`backend-dev` and `mobile-dev` write application code, and only one build may be
in flight at a time — `app/dist/` is one shared directory, so two concurrent
builds overwrite each other and the second sees a bundle it did not produce.

### Who may write what

The operative rule, and it is narrower than "everyone but Users":

- **Readers — findings only.** `strategy-lead`, `release-notes-writer`, all of
  Design, `architect`, `qa-engineer`, `perf-reviewer`, `data-integrity-reviewer`,
  `security-reviewer`, `platform-reviewer`, and both Users agents. They report to
  `docs/reviews/`; they do not edit `app/`.
- **Writers — `backend-dev` and `mobile-dev` only.** `backend-dev` owns
  `app/src/logic/`, the store, persistence, import/export; `mobile-dev` owns
  `app/src/screens/`, `app/src/ui/`, `.native.ts` and the Expo config.
- **`engineering-lead` holds the branch and the build lock** and routes, but is
  not itself the implementer.
- **`test-author` is the one narrow exception** — it may add files under
  `app/tests/` and nothing else. It reports a bug it finds rather than fixing it,
  because a test written to pass is not a test.

A reviewer that edits the thing it reviews is not an independent check. That is
the whole reason the split exists, so treat a reader editing `app/` as a bug in
the setup.

### Handoffs are files, not context

A team's output is a file, and that file is what the next phase reads:

```
docs/reviews/strategy-<date>.md
docs/reviews/design-<date>.md
docs/reviews/users-<date>.md
docs/reviews/release-notes-<date>.md
```

Findings are committed because Engineering implements from them, and because a
review that lives only in a conversation is lost when the conversation ends. A
finding that nobody acts on is worse than no review — it looks like progress.

Before building, check `FIX-QUEUE.md`: a finding already there is not new.

### Running a build

Hand the findings to `engineering-lead` and let it run the loop in
`.agents/skills/allfold-ship-loop/`. The fixed order is **conflicts before
tests** — a bad merge is cheapest to catch while the context is still fresh.
The lead takes the build lock in step 1 and releases it in step 5.

The gates are read from `AGENTS.md` and `app/package.json`, never from the skill:
`npm test`, `npm run typecheck`, the dead-code check, and `allfold-verify`.

### What stays gated on Jeremy

`never_confirm` means the implementers edit and run code without asking. It does
**not** mean anything leaves the machine:

- **Push, PR, and merge are not automated.** The loop ends at a prepared branch
  and a report. Ask before opening a PR.
- Findings under `docs/reviews/` are committed; the build branch is separate.

### Before the first run

- **The preview builds from `main`.** The rule names the merged trunk rather than
  an integration branch, because no such branch exists here (only `main` and
  `chore/remove-prototype`, checked 2026-11-13). `main` is the PR merge target, so
  it holds the merged work; a rule naming a branch nobody maintains would fail at
  the moment it is needed.
- **The build lock is a convention, not yet enforcement.** A lockfile under `app/`
  would be real; today it is a rule the lead follows.
- **No device is available** (`/dev/kvm` is absent), so `platform-reviewer` traces
  divergence in source and must say `UNVERIFIED` where a device is the only way to
  know.
- **Cap tester concurrency on the invoking conversation.** A `.md` file cannot
  set it — there is no such frontmatter field — so twenty simultaneous browsers is
  what you get by default. Run them in small batches.
