# Fix queue

Decided changes that are **not built yet**. Docs (`docs/`, `README.md`,
`AGENTS.md`) already describe the decisions; the code has not caught up.

Jeremy adds to this list during doc review; work starts after the docs pass.
Delete an entry when its code change lands.

| # | Change | Where the code is now | Kind |
|---|--------|------------------------|------|
| 5 | **Sync is user-selectable** in Settings: auto-sync *or* never | decided as "required, no sync button" | reverse a decision |
| 6 | **Backup to the user's own Google Drive / Dropbox** | not built | new |
| 7 | **Every date field uses the day picker**, not a typed `YYYY-MM-DD` | 4 typed fields still: transaction, transfer and trade dates in `screens/Editors.tsx`, and "Next due" in `screens/PlannedEditor.tsx` | consistency |

## Doc-only items (no code change)

- Audience is the general public, not one person — docs only.
- Never mention Trading 212 or any broker — docs only.
- Write about the app in the present tense; never "built today" / "this session".

## Notes

- Item 5: the sync switch already exists in Settings as "Not built"; it becomes a
  real choice (auto-sync / never) when sync ships.
- Item 6: backup to cloud storage reuses the plain JSON the file backup already
  writes — only the destination changes.
- Item 18 (built): the optional extra invoice fields, hidden behind a "More
  details" section. Settled as the client's tax reference — a printed string, not
  a VAT line — so no rate is applied and the "owed" totals are untouched.
