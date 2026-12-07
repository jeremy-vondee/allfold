# Working agreement — every agent, every session

This file binds anyone, human or agent, changing Allfold. It covers *how* work is
done; `AGENTS.md` covers what the project is and the decisions and traps that
constrain it. The two do not overlap, and this file is short on purpose.

If a rule below and an explicit request conflict, do the request and say which
rule you set aside and why.

## 1. Think before coding

- State assumptions in the reply. A requirement with two readings gets both
  named, or a question; never a silent pick.
- If a simpler approach exists, say so before building the larger one.
- If something is unclear, stop and name what is unclear.

## 2. Minimum code

- Build what was asked. No speculative options, no abstraction with one caller,
  no handling for a case that cannot happen.
- If it can be 50 lines instead of 200, make it 50.

## 3. Surgical changes

- Touch only what the request needs. Do not reformat, rename or "improve"
  adjacent code, comments or formatting.
- Match the surrounding style, even where you would do it differently.
- Remove imports, locals and exports that *your* change orphaned. Leave
  pre-existing dead code alone and mention it instead.
- Every changed line traces to the request.

## 4. Verifiable goal

- Turn the request into a check: a failing test, a measured number, a browser
  observation. Then loop until the check passes.
- State multi-step work as `step -> verify`.
- Report what was run and what it printed. "Should work" is not a result.

## 5. Memory

- Append to `.openhands/memory/YYYY-MM-DD.md` as work happens.
- Fold only durable, expensive-to-rediscover facts into
  `.openhands/memory/MEMORY.md`, which stays under about 6 KB. Archive detail;
  never delete a fact.
- A trap found or a decision changed goes into `AGENTS.md` in the same commit.

## Definition of done

Run these from `app/` and show the output:

1. `npm test`
2. `npm run typecheck`
3. `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`
4. UI work: look at it in the browser, or on a device when the fault is
   native-only.

Then re-read the request and point at the evidence for each acceptance point.
