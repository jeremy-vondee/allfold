# Onboarding: setup that ends with your money

**Date:** 2026-11-29
**Status:** approved 2026-11-29 (Jeremy). Build in one change.

> **One build, one PR.** An earlier draft split this into two phases; that split
> was my doing and it is withdrawn. The flow below ships as one change. Sync is
> the only thing after it, and sync begins once sign-in exists.
**Mockups:** `mockups-onboarding/index.html` (tabs B, C3, D3b) — throwaway, not the app.
**Supersedes:** three shapes proposed in conversation before this one (A alone;
sign-in deferred entirely; a two-phase split). They were alternatives explored,
not decisions, and they are not to be built from.

## Intent and why

Allfold's first run asks every *preference* the app needs — primary currency,
extra ledgers, shorten amounts, sample data — and then hands the user an empty
Wallets tab. The app is correct and empty, and the way in (wallet → account →
transaction, or Settings › Import) is something they have to discover.

The thing missing is not another question about the app. It is the user's own
money. Onboarding should end with something that is theirs: either their
imported history or a first wallet they created, and then one real entry so the
loop is understood by having been done.

## Goals

- A first-run user reaches a screen showing *their* figures, not an empty state,
  without hunting for the import feature.
- The app asks the one question it cannot infer: does this person have history
  to bring in, or are they starting from zero?
- The tour teaches the transaction loop by completing it, and leaves a real
  entry behind.
- Nothing is created, imported or written until the user confirms it.
- Setup stays short: the wall becomes one screen plus one question.

## Non-goals

- No Google sign-in in this build. Sync does not exist, so an account would
  promise something the app cannot do. (See "Sign-in" below.)
- No new import UI. The existing Import screen is the only importer.
- No carousel of feature cards before the app.
- No theme question, no profile, no permissions beyond what a step needs.

## Anti-goals

- Opening a brand-new app on invented balances presented as the user's money.
- A tour that blocks the interface, or fires more than once.
- A setup step that can be skipped into a dead end — every exit lands somewhere
  usable.
- Copy that claims encryption, sync or backup the build does not have.

## Constraints (from the code as it stands)

- `Root.tsx` renders `OnboardingScreen` **instead of** the app while
  `!onboarded`, so there is no nav stack to push onto during setup. A pushed
  `import` route only renders once `onboarded` is true.
- `completeOnboarding(primary, others, sample)` (AppState) sets the currencies,
  optionally seeds the sample, and sets `allfold.onboarded`.
- The add sheet is a route, `{ name: 'add', id }`, where `modeFromRouteId` maps
  any unknown id to the transaction form.
- `walletTemplates.ts` and `addAccountWithWallet` already create a wallet and an
  account in one step, in the account's own currency.
- Import already detects each file's currency and account and can create both.
- `BackupScreen` (`{ name: 'backup' }`) exists and writes a real file today.

## Approaches considered

**A — preferences only, all guidance behind the screen.** One onboarding screen;
the empty Wallets tab becomes the teacher (three doors: add a wallet, import,
look around). Rejected as the *whole* answer, not because it is wrong: it is
still the right shape for the empty state, and this design keeps it. It loses
because the first figure a user sees is still not theirs, and the import door is
one they must choose from an empty screen with nothing to anchor it.

**B — setup that ends with your money.** Currency → "where is your money now?"
→ import / tell it myself / look around → land on real figures. **Chosen.**

**A hybrid wizard** (five or six steps: currency, wallet, account, budget,
investments) was rejected: YNAB is the standing evidence that an onboarding
course is a reason to quit, and every extra screen is another place to leave.

## The flow as decided

1. **Currencies** — today's screen, unchanged in substance: first tap is the
   primary, later taps add ledgers, "Shorten large amounts?" above the grid,
   sample-data tick, one CTA. Copy tightened; the sample tick stays.
2. **Where is your money now?** — one screen, three doors and one exit:
   - *Import a bank file* → `completeOnboarding`, then push `{ name: 'import' }`
     so the real Import screen is the first thing the app shows. The user can
     back out of it into Wallets; nothing is written until they confirm.
   - *Tell it myself* → a third step: wallet templates (Everyday / Savings /
     Travel / Investments) plus an account name, creating wallet + account
     together in the primary currency, then Wallets. The template fills the
     wallet's name, icon, colour and the account's type; the account name is the
     one field the user types, defaulted to the template's own name and editable.
     A balance field is not asked for — the import or the first transactions
     fill it.
   - *Look around first* → `completeOnboarding(…, sample: true)`, i.e. today's
     sample tick, moved into this choice.
   - *Skip for now* → empty Wallets, with the redesigned empty state (below).
3. **Landing** — Wallets, showing real figures. On a ledger with no
   transactions, one **first-entry card** replaces the current sample-file card.

### Where each choice lands

| Choice | Setup closes onto | What is written | What the user sees |
|---|---|---|---|
| **Import a bank file** | the existing Import screen, pushed | nothing until they confirm the import | the importer; Back goes to Wallets |
| **Tell it myself** | Wallets | one wallet + one account, in the primary currency | the account at £0 and the first-entry card |
| **Look around first** | Wallets | the sample ledger | the demo figures and the existing "Sample data" banner, with **Start fresh** |
| **Skip for now** | Wallets | nothing | the three-door empty state (add a wallet, import a file, look around) |

Two rules fall out of this and are worth pinning in a test:

- **The first-entry card needs an account to post to.** On an empty ledger the
  card cannot exist — there is nowhere for the transaction to go — so "Skip"
  lands on the empty state, whose first door is "add a wallet". The card appears
  as soon as an account exists and no transaction does.
- **"Look around first" is the sample tick, moved.** It is not a fourth kind of
  data: it is `completeOnboarding(..., sample: true)`, the same seed, the same
  banner, the same one-tap way out.

### The first entry (C3)

The card says what it is: "Log your first transaction — this is a real entry, it
appears on Wallets straight away." It pushes `{ name: 'add', id: 'first' }`.
`id === 'first'` opens the transaction form with an example pre-filled — amount
£3.20 (in the account's currency), payee "Coffee", category Coffee, the only
account — and one hint line above the fields saying it can all be edited. Saving
writes a real transaction through the existing `addTransaction` mutation; the
card disappears because the ledger is no longer empty.

The example is a *starting point*, not a demo record: nothing is written unless
Save is pressed, and the values are ordinary ones the user can overwrite.

### The empty state — PINNED, not in this build

What it is for, since it came up: the three-door state is the Wallets tab when
there are **no accounts at all** — no wallet, so nothing to show and nothing to
post a transaction to. Its doors are the only three ways out of that: add a
wallet, import a file, or look around with the sample. It is reached by picking
"Skip for now", by deleting the last account, and by adding a currency whose
ledger is new.

It is **pinned out of this build**. Today's `TrySampleCard` keeps that job — it
already offers the sample files and an import link — and the first-entry card
never collides with it, because the first-entry card needs an account and the
empty state is precisely the absence of one. Revisiting it is its own change,
with its own mockup, once the rest of this flow has been used.

### Sign-in (D3b, with Google)

Sign-in is in this build. What it must *do* on day one is the part that matters:
an account with nothing behind it is a promise with no delivery, so Google
sign-in's first job is **encrypted backup to the user's own Google Drive** — the
locked decision, and the only cloud destination that needs no server of ours.
`drive.appdata` is a non-sensitive scope, so there is no Google verification
review; the app writes one sealed backup file into its own hidden app folder and
can read it back on a new phone.

Sync stays out. It needs a server to arbitrate between devices, and it is a phase
of its own; when it lands it rides the same account and the same key.

**The moments, in order:**

1. **Onboarding does not ask.** No gate, no step, no interruption.
2. **The nudge, once there is something to lose.** A card on Wallets when the
   ledger holds transactions and no account is signed in: "Your ledger lives on
   this phone" — **Sign in** (Google) and **Later**. Dismissing it is remembered;
   it does not return on every open.
3. **Settings, always.** "Signed in — No account" / "Devices — This phone only"
   with **Sign in**, and once signed in: the account's address, "Backed up — <when>",
   **Back up now**, and **Sign out** (which leaves the local ledger untouched).

**What is never said:** that a signed-in ledger syncs. Until sync exists the copy
speaks only about a backup, and Settings says "This phone only" in both states.

**Zero-knowledge holds.** The backup is sealed with the same envelope the file
export uses (`createVault` + AES-GCM), so the bytes in Drive are unreadable to
Google and to Allfold. The passphrase question is the one already answered by the
export path: a device-key-sealed backup opens only on that device, so a
Drive backup meant to be restored on a new phone must carry a passphrase — the
screen says so plainly and offers it, rather than silently producing a backup
that cannot be opened anywhere else.

**Prerequisite the app cannot supply:** Google OAuth client IDs, created in the
Google Cloud Console (web + Android, with the app's redirect scheme), and the
Drive API enabled on that project. Jeremy creates them; they are configuration,
not code.

## What this touches

| File | Change |
|---|---|
| `screens/OnboardingScreen.tsx` | second step (the three doors), third step (wallet template), tightened copy |
| `state/AppState.tsx` | `completeOnboarding` gains a `then` hint (`'import' \| 'wallet' \| 'sample' \| 'none'`) so the landing can act on it |
| `ui/Root.tsx` | after onboarding, honour the hint by pushing the import route |
| `screens/WalletsScreen.tsx` | first-entry card + redesigned empty state; `TrySampleCard` no longer rendered here |
| `screens/AddSheet.tsx` | `id === 'first'` prefill + hint line |
| `ui/components.tsx` | a `Door` row (icon, title, description, chevron) if none fits |
| `screens/SettingsScreen.tsx` | Account row: Sign in / account address / Back up now / Sign out |
| `logic/backupDrive.ts` (new) | Drive app-folder upload, download and "latest backup" — pure against an injected fetcher, tested with a fake |
| `logic/auth.ts` (new) | the OAuth seam: `signIn`, `signOut`, the token held in the keystore, and the scopes |
| `ui/notify` / `state/AppState.tsx` | the signed-in state, the backup timestamp, and the one-time nudge flag |
| `tests/` | first-run rules: which landing each choice produces; the prefill is a starting point, not a write |

## What is left to the builder

- Confirmed: the wallet step does **not** ask for a balance — the import or the
  first transactions fill it.
- Exact copy for the second step's three doors (the mockup's is a starting
  point, not a spec).
- Whether the wallet-template step also offers "I'll do this later" (it should,
  and it should land on the empty state rather than a dead end).
- The first-entry example's amount/payee/category per primary currency — one
  constant, kept in `logic/` so it is testable and cannot drift between the card
  and the sheet.
- The first-entry card can be dismissed without entering anything; it falls back
  to the empty state and does not return.

## House rules this must satisfy

- **No dead code.** `TrySampleCard` stops being rendered from Wallets; check
  whether anything else uses it before deleting, and remove what the change
  orphans rather than leaving an export nothing reads.
- **Accessibility roles.** A new door row is `accessibilityRole="button"` with a
  label that names the action, not the icon. `tests/a11y.test.mjs` scans every
  role literal against React Native's native enum — a web-only role crashes
  Android.
- **Figures go through `Figure`.** The landing screen's figures already do; the
  new first-entry hint contains an example amount, which is a string in the
  hint, not a live figure — say so in a comment so it is not mistaken for one.
- **Every refusal names the field.** The wallet step's save can refuse (no name,
  no template); it goes through `logic/fieldError.ts` like every other editor.
- **Tests pin the rules, not the markup.** The landing decision belongs in
  `logic/` (a pure function from the choice to what the app should do), so it is
  tested without a renderer; the screen only carries it out.
