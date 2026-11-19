# Allfold — Implementation Plan

> The phase table mirrors `README.md` → "Roadmap". This file adds the reasoning
> and the dependency constraints. If the two disagree, the code and each phase's
> own tests are right.

## 1. Phases

| Phase | Scope | State |
|-------|-------|-------|
| 0 | Clickable design prototype — all screens (built, then removed once the app superseded it) | done |
| 1 | App shell: Expo + TypeScript, navigation, theming | done |
| 2 | Storage: integer minor units, validation, seed, persistence | done |
| 3 | Wallets, accounts, transactions, categories — real data entry | done |
| 4 | Multi-currency: rates, conversion, per-currency ledgers | done |
| 5 | Budgets and planned payments | done |
| 5a | Invoices — who owes you, mark paid, beside planned payments | done |
| 5b | An invoice saved as a PDF to send on (written by hand, no library) | done |
| 5c | An invoice saved as a CSV to open in a spreadsheet | done |
| 5d | An invoice can carry optional "more details" (business, customer, invoice, payment), shown only when asked for and printed on the PDF and CSV | done |
| 6 | Insight and charts | done |
| 7 | Investments: holdings, instrument search, allocation pie | done |
| 8 | Prices: delayed quotes behind one seam | done |
| 9 | Sync: auth, zero-knowledge E2EE, push/pull (user may opt out) | **not started** |
| 10 | Import from other apps (CSV → QIF → OFX → XLSX → JSON), multiple files at once | done |
| 10a | Export and backup to a file (plain JSON, unencrypted) | done |
| 11 | Security: Argon2id + AES-GCM, biometric unlock, PIN, encrypted backup | not started |
| 12 | Notifications: budget amber/red alerts and upcoming-payment reminders, with user-set lead times | done |
| 13 | Backup to the user's Google Drive / Dropbox | not started |
| 14 | App Store / Play Store packaging, native keychain | not started |
| 15 | PWA: installable, offline, home-screen icon | done |

### Enhancements queued against done phases

Decided changes that refine phases already marked done. Tracked in
`FIX-QUEUE.md`; they do not reopen a phase, they land on top of it.

| Phase | Enhancement |
|-------|-------------|
| 3 | A small settings icon where categories are used taps through to the categories screen |
| 1 | Long chip rows become dropdowns |

Built since this list was drawn: **bottom sheets drag down to dismiss**, and
**motion where it suits** — a screen fades and lifts when the place changes, and
a figure that changes shape eases to its new size (`ui/motion.tsx`).

## 2. Why this order

The order is a dependency graph, not a preference:

- **Shell before storage.** The shell decides the module layout; retrofitting
  structure onto a running app is the expensive mistake.
- **Storage before any screen.** The money representation — integer minor units,
  one ledger per currency — is the decision *every* total depends on. Getting it
  wrong means rewriting all of them.
- **Phases 3–8 are the wallet-and-investment feature set in dependency order.**
  The pie needs holdings; prices need holdings; reports need transactions.
- **Security sits late on purpose.** It is *designed* behind seams now (storage
  and market data are each one swappable function) so that adding encryption is a
  swap rather than a rewrite — but there is nothing worth encrypting until the
  feature set is complete.
- **Sync (phase 9) needs real data to sync**, which is why it follows the feature
  set rather than leading it.

## 3. Phase 9 and 11 — where the next design effort goes

Phase 9's key-derivation question is now **settled** (passphrase-derived KEK
wrapping a random data key — see [`SYNC.md`](./SYNC.md)), and its security core
is built: `logic/argon2.ts`, `logic/blake2b.ts`, `logic/vault.ts`,
`logic/sync.ts`. What remains before phase 9 ships is the parts that are not
cryptography: Google OAuth, a server, the sync client, the Settings UI, and the
Web Worker that keeps Argon2's cost off the main thread.

Phase 11 (the local lock screen) is still not started, and is the other phase
that needs design *before* code.

**Already fixed (locked decisions):**

- Auth is **Google OAuth** (OAuth 2.0 + OIDC).
- Sync is **user-selectable in Settings**: auto-sync (push on change, pull on
  open) or **never sync**.
- Sync is **zero-knowledge E2EE** when on.
- Backup goes to the user's own **Google Drive or Dropbox**.
- Security is **Argon2id + AES-GCM**, biometric/passkey first with PIN fallback,
  auto-lock default 1 min + lock on background, wipe-after-failed-attempts
  default OFF, flip-to-hide.
- **Notifications** (budget amber/red, upcoming payments) each carry a user-set
  lead time.

**Genuinely open** — to be designed before building; see
[`BACKEND-SCHEMA.md`](./BACKEND-SCHEMA.md):

- The server-side data model and its relationship to the one local blob.
- The sync protocol: what unit syncs, how conflicts resolve, how a cursor or
  version vector works.
- Where encryption is applied, and how keys derive from the Google identity
  without the server ever seeing plaintext.
- How the local `KeyValueStore` seam grows into, or alongside, SQLite.

## 4. Definition of done for a phase

1. Works against the **live demo data**, in **both themes**.
2. `npm run typecheck` clean.
3. `npm test` passes.
4. Contrast checked if the phase touches colour or layout.
5. The five standing amendments still hold.
6. `README.md`'s "What it does" / "Roadmap" and this file updated.

## 5. Working agreement

- **Requirements arrive incrementally**, driven by the owner using the app and
  reporting what looks wrong. His description is usually accurate, and the cause
  is usually one step from where he saw it.
- **When a new instruction arrives mid-task, queue it — do not stop and switch.**
  Finish the work in flight, then pick the queued item up.
- **Explain decisions in plain language.** The owner is not a mobile developer;
  define tooling terms and never assume a command is understood.
- The **app is the design of record**. A handful of decisions were deliberately
  not carried over from the Phase 0 prototype (now removed); those are the three
  documented exceptions in `AGENTS.md`.
