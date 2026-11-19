# Allfold — documentation

The project's standing documents. Each is derived from the code and from
`README.md` and `AGENTS.md`. **Where a doc and the code disagree, the code is
right** — the doc is wrong and should be fixed in the same commit.

| Doc | Answers |
|-----|---------|
| [PRD.md](./PRD.md) | What the product is, who it is for, what is in and out of scope |
| [TRD.md](./TRD.md) | How it is built: stack, modules, data, seams |
| [APP-FLOW.md](./APP-FLOW.md) | How a user moves through the app |
| [UI-UX-BRIEF.md](./UI-UX-BRIEF.md) | How it looks and feels, and why |
| [IMPLEMENTATION-PLAN.md](./IMPLEMENTATION-PLAN.md) | What is built in what order, and why |
| [BACKEND-SCHEMA.md](./BACKEND-SCHEMA.md) | The server side — **proposal, not built** |
| [superpowers/specs/](./superpowers/specs/) | Design docs for features that are designed before they are built — **proposals, not built** |

## Relationship to the two older docs

- **`README.md`** — the front door: what the app does, how to run it. The PRD is
  the fuller "what and why".
- **`AGENTS.md`** — the decision log and the trap list, and the authority on
  *why* a choice was made. These docs summarise the resulting decisions;
  `AGENTS.md` remains where new decisions land.

## Keeping these honest

A doc that drifts from the code is worse than no doc, because it is trusted.
When a change makes a statement here false, fix or delete that statement in the
same commit.
