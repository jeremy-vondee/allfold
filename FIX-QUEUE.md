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
| 18 | **An invoice carries more than a name, an amount and a date** — the client's email and phone, and tax/VAT — with the extra fields shown only when the user asks for them, and the PDF laid out to the supplied invoice template | `Invoice` is `payee, amount, currency, due, paid?, note`; `InvoiceEditor` has no "more details" section; `invoicePdf.ts` prints only the current fields | new |

## Doc-only items (no code change)

- Audience is the general public, not one person — docs only.
- Never mention Trading 212 or any broker — docs only.
- Write about the app in the present tense; never "built today" / "this session".

## Notes

- Item 5: the sync switch already exists in Settings as "Not built"; it becomes a
  real choice (auto-sync / never) when sync ships.
- Item 6: backup to cloud storage reuses the plain JSON the file backup already
  writes — only the destination changes.
- Item 18: the extra fields are **optional and hidden by default** — a simple
  invoice stays a name, an amount and a date, and the user opens a "More details"
  section to add the rest. Two things are undecided and must be settled before
  code: whether "tax/VAT" is the client's tax reference (a printed string) or a
  VAT *line* (a rate applied to the amount, giving a net/gross split, which would
  touch the "owed" totals), and the invoice template the PDF is to be laid out to.
