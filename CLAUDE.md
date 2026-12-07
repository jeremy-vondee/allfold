# CLAUDE.md

The project's instructions live in `AGENTS.md`; read it before changing anything
structural. The short agreement that binds every session is
`.agents/WORKING-AGREEMENT.md`. Its four rules:

1. **Think before coding** — state assumptions; a requirement with two readings
   gets both named or a question.
2. **Minimum code** — build only what was asked.
3. **Surgical changes** — every changed line traces to the request.
4. **Verifiable goal** — turn the request into a check and loop until it passes.

Done means `npm test`, `npm run typecheck` and the unused-code pass are green
(run from `app/`), plus browser or device evidence for UI work.
