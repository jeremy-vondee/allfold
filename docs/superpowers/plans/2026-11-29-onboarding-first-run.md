# First run: setup that ends with your money — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Allfold's first run into two questions plus a landing on the user's own money, and give Google sign-in its first real job (a sealed backup to the user's own Drive).

**Architecture:** The rules — which landing each answer produces, what the first entry is pre-filled with, how a Drive backup is addressed — live in pure modules under `src/logic/`, tested with `node --test` and an injected `fetchImpl` (the pattern `quotes.ts` already uses). Screens carry the rules out and own none. Sign-in is a seam: URL building and token exchange are pure and tested; the platform glue is thin.

**Tech Stack:** Expo SDK 58, React Native Web, TypeScript, `node --test` (no network, no renderer), `expo-secure-store`, `expo-auth-session` (new), WebCrypto/AES-GCM via `logic/vault.ts`.

**Spec:** `docs/superpowers/specs/2026-11-29-onboarding-design.md`

## Global Constraints

- Money is integers in minor units; only `store.ts` converts. Nothing here formats money except through `figure()`.
- Every displayed amount goes through `Figure`/`MaybeHidden`; a literal amount inside a sentence is copy, not a figure — comment it.
- `Text`/`TextInput` only from `src/ui/Text.tsx`.
- `accessibilityRole` must be a value React Native accepts natively; web landmark roles go on `role=`.
- No third-party scripts; no new runtime dependency except `expo-auth-session` (+ its `expo-web-browser` peer).
- Nothing is written to the dataset without an explicit save.
- Tests import `src/logic/*.ts` directly (Node 24 type stripping); screens are not unit-tested.
- The tree holds at zero unused imports/locals/params/exports.

## Review Focus

- **A user who picks "Skip" must never meet a dead end.** Expected: the empty Wallets tab still offers a way in (today's sample/import card). Failure looks like a blank tab.
- **The first-entry card appears in exactly one state** — `accounts >= 1 && transactions === 0 && !dismissed` — never on an empty ledger (nowhere to post) and never beside real entries.
- **A Drive backup restored on a new phone.** Expected: refused with a sentence naming the passphrase, never "corrupt file".
- **Sign-in with no client IDs configured.** Expected: the row says it is not configured; tapping opens no blank browser.
- **Backing up twice leaves one file**, and a failed upload does not move "Backed up" time.

---

### Task 1: The landing rules, pure

**Files:**
- Create: `app/src/logic/firstRun.ts`
- Test: `app/tests/firstRun.test.mjs`

**Interfaces:**
- Produces:
  - `type SetupChoice = 'import' | 'wallet' | 'sample' | 'skip'`
  - `landingFor(choice: SetupChoice): { push: 'import' | null; seedSample: boolean; createWallet: boolean }`
  - `FIRST_ENTRY: { payee: string; category: string }`
  - `firstEntryFor(currency: CurrencyCode): { amountMinor: number; payee: string; category: string }`
- Consumes: `CurrencyCode` from `../types`; the decimal count from `../data/currencies`.

- [x] **Step 1: Write the failing test**

```js
import { landingFor, firstEntryFor, FIRST_ENTRY } from '../src/logic/firstRun.ts';

test('import lands on the importer and writes nothing', () => {
  assert.deepEqual(landingFor('import'), { push: 'import', seedSample: false, createWallet: false });
});
test('wallet creates one wallet and does not seed', () => {
  assert.deepEqual(landingFor('wallet'), { push: null, seedSample: false, createWallet: true });
});
test('sample seeds and does not push', () => {
  assert.deepEqual(landingFor('sample'), { push: null, seedSample: true, createWallet: false });
});
test('skip lands on the empty-ledger card', () => {
  assert.deepEqual(landingFor('skip'), { push: null, seedSample: false, createWallet: false });
});
test('the first entry is a plausible amount in the account currency', () => {
  assert.equal(firstEntryFor('GBP').amountMinor, 320);   // £3.20
  assert.equal(firstEntryFor('JPY').amountMinor, 500);   // ¥500 — no decimals
  assert.equal(firstEntryFor('GBP').payee, FIRST_ENTRY.payee);
});
```

- [x] **Step 2: Run to verify it fails**

Run: `cd app && node --test tests/firstRun.test.mjs`
Expected: FAIL — cannot find module `../src/logic/firstRun.ts`.

- [x] **Step 3: Implement `app/src/logic/firstRun.ts`**

`landingFor` is a `switch` with a `default: throw` guarded by `never`, so a fifth choice cannot be invented. `firstEntryFor` returns `FIRST_ENTRY` with the amount scaled by the currency's decimal count — a zero-decimal currency gets `500`, a two-decimal one `320`. Comment why: the example must be a plausible amount in the user's own currency, not £3.20 written in yen.

- [x] **Step 4: Run to verify it passes**

Run: `cd app && node --test tests/firstRun.test.mjs`
Expected: PASS, 5 tests.

- [x] **Step 5: Commit**

```bash
git add app/src/logic/firstRun.ts app/tests/firstRun.test.mjs
git commit -m "feat(first-run): one place that says where each setup answer lands"
```

---

### Task 2: Onboarding asks the second question

**Files:**
- Modify: `app/src/screens/OnboardingScreen.tsx`

**Interfaces:**
- Consumes: `SetupChoice` (Task 1); `WALLET_TEMPLATES` from `../data/walletTemplates`; `useApp().completeOnboarding` (Task 3 signature).
- Produces: nothing importable.

- [x] **Step 1: Add the step state and the second screen**

Local `step: 1 | 2 | 3` and `choice: SetupChoice | null`. Step 1 is today's screen with the CTA reading "Continue" (it no longer finishes). Step 2 is three doors plus **Skip for now** (`skip` finishes). Step 3, for `wallet` only, is the template row plus an account-name field defaulted to the template's name, with "I'll do this later" → `skip`.

- [x] **Step 2: Move the sample tick into the "Look around first" door**

The footer checkbox goes: sample data is now one of the four answers. `finish()` calls `app.completeOnboarding(picked, others, choice, template)`.

- [x] **Step 3: Typecheck and smoke**

Run: `cd app && npm run typecheck`
Expected: no output. Then `npm run build:web`, load `http://localhost:12000/` in a fresh profile: three steps reachable, Skip lands on Wallets, no console errors.

- [x] **Step 4: Commit**

```bash
git add app/src/screens/OnboardingScreen.tsx
git commit -m "feat(onboarding): ask where the money is, and stop asking for the rest"
```

---

### Task 3: `completeOnboarding` carries the answer

**Files:**
- Modify: `app/src/state/AppState.tsx`
- Modify: `app/src/ui/Root.tsx`

**Interfaces:**
- Consumes: `landingFor`, `SetupChoice` (Task 1); `addWalletWithAccount` (existing mutation).
- Produces: `completeOnboarding(primary, others, choice, template?): void`, and `pendingPush: 'import' | null` on the app state.

- [x] **Step 1: Change the signature and the body**

`completeOnboarding` keeps its currency work, then branches on `landingFor(choice)`: `seedSample` → today's sample path; `createWallet` → `addWalletWithAccount` with the chosen template in the primary currency; `push: 'import'` → set `pendingPush`.

- [x] **Step 2: Root honours `pendingPush` once**

An effect on `pendingPush` pushes `{ name: 'import', id: '' }`, then clears it, so a reload does not re-open the importer.

- [x] **Step 3: Verify**

Run: `cd app && npm run typecheck && npm test`
Expected: clean, all pass.

- [x] **Step 4: Commit**

```bash
git add app/src/state/AppState.tsx app/src/ui/Root.tsx
git commit -m "feat(onboarding): the answer decides what is created and where you land"
```

---

### Task 4: The first entry is the tour

**Files:**
- Modify: `app/src/screens/WalletsScreen.tsx`
- Modify: `app/src/screens/AddSheet.tsx`
- Modify: `app/src/state/AppState.tsx` (a `firstEntryDismissed` flag, read and written like `demoDismissed`)
- Test: `app/tests/firstRun.test.mjs` (Task 1's assertions pin the values)

**Interfaces:**
- Consumes: `firstEntryFor` (Task 1).
- Produces: route id `'first'` opens the transaction form pre-filled.

- [x] **Step 1: The card**

On Wallets, when `data.accounts.length >= 1 && data.transactions.length === 0 && !firstEntryDismissed`, one `Card`: "Log your first transaction", a sub line, **Log it** (`nav.push({ name: 'add', id: 'first' })`) and **Not now** (`app.dismissFirstEntry()`). It sits above the existing `TrySampleCard` block, which stays untouched.

- [x] **Step 2: The prefill**

In `AddSheet`, `id === 'first'` is the transaction form with `firstEntryFor(accountCurrency)` seeded into amount, payee and category, plus one hint line: "Everything here can be changed — nothing is saved until you press Save." The amount in that sentence is copy: comment it.

- [x] **Step 3: Verify by hand on web**

Empty ledger → create one wallet → Wallets shows the card → tapping opens the sheet pre-filled → dismissing leaves the empty state.

- [x] **Step 4: Commit**

```bash
git add app/src/screens/WalletsScreen.tsx app/src/screens/AddSheet.tsx app/src/state/AppState.tsx
git commit -m "feat(wallets): the first entry is the tour, and it is editable"
```

---

### Task 5: Google sign-in, pure half

**Files:**
- Create: `app/src/logic/googleAuth.ts`
- Test: `app/tests/googleAuth.test.mjs`

**Interfaces:**
- Produces:
  - `GOOGLE_SCOPES: string[]` — `openid`, `email`, `https://www.googleapis.com/auth/drive.appdata`
  - `authorizeUrl(opts: { clientId: string; redirectUri: string; codeChallenge: string; state: string }): string`
  - `exchangeCode(opts: { clientId: string; redirectUri: string; code: string; codeVerifier: string; fetchImpl?: typeof fetch }): Promise<{ accessToken: string; refreshToken?: string; email?: string }>`
  - `refreshAccess(opts: { clientId: string; refreshToken: string; fetchImpl?: typeof fetch }): Promise<{ accessToken: string }>`
- Consumes: nothing from earlier tasks.

- [x] **Step 1: Failing tests** — the authorize URL carries `access_type=offline`, `prompt=consent`, the PKCE challenge and the exact scope string; `exchangeCode` posts `grant_type=authorization_code` and turns a non-200 into a thrown error naming the status; a token response without `access_token` throws rather than returning an empty string.
- [x] **Step 2: Run to verify they fail** — `cd app && node --test tests/googleAuth.test.mjs`.
- [x] **Step 3: Implement** with `URL`/`URLSearchParams` and the `fetchImpl` seam; read the email from the `id_token` payload (base64url) — no verification here, the token arrived over TLS from Google's own endpoint.
- [x] **Step 4: Run to verify they pass**, then commit.

---

### Task 6: Drive backup, pure half

**Files:**
- Create: `app/src/logic/driveBackup.ts`
- Test: `app/tests/driveBackup.test.mjs`

**Interfaces:**
- Produces:
  - `DRIVE_FILENAME = 'allfold-backup.json'`
  - `uploadBackup(opts: { token: string; bytes: Uint8Array; savedAt: string; fetchImpl?: typeof fetch }): Promise<{ id: string }>` — creates or updates the one file in `appDataFolder`, never a second copy
  - `latestBackup(opts: { token: string; fetchImpl?: typeof fetch }): Promise<{ id: string; savedAt: string } | null>`
  - `downloadBackup(opts: { token: string; id: string; fetchImpl?: typeof fetch }): Promise<Uint8Array>`
- Consumes: nothing; the bytes come from `logic/backup.ts` at the call site.

- [x] **Step 1: Failing tests** — an upload with no existing file POSTs to `/upload/drive/v3/files` with `uploadType=multipart`; an upload when one exists PATCHes that id; `latestBackup` on an empty list returns `null`; a 401 throws naming "sign in again".
- [x] **Step 2: Run to verify they fail.**
- [x] **Step 3: Implement** against the injected `fetchImpl`; the multipart body is built by hand (no dependency) and the metadata part declares `parents: ['appDataFolder']`.
- [x] **Step 4: Run to verify they pass**, then commit.

---

### Task 7: The glue — auth state, nudge, Settings

**Files:**
- Create: `app/src/ui/auth.ts`
- Modify: `app/src/state/AppState.tsx`
- Modify: `app/src/screens/SettingsScreen.tsx`
- Modify: `app/src/screens/WalletsScreen.tsx`
- Modify: `app/app.json` (`extra.googleClientId`, empty by default)

**Interfaces:**
- Consumes: Tasks 5 and 6; `buildBackup` (`logic/backup.ts`); `createVault`/`encrypt` (`logic/vault.ts`).
- Produces: `signIn(): Promise<Result>`, `signOut(): void`, `backUpNow(passphrase: string): Promise<Result>`.

- [x] **Step 1: The seam and its honest empty state** — with no `googleClientId` in `extra`, `signIn` returns `{ ok: false, error: 'Sign-in is not configured on this build.' }` and the row says the same; nothing opens.
- [x] **Step 2: Settings rows** — not signed in: "Signed in / No account" + **Sign in with Google**; signed in: the email, "Backed up — <date or Never>", **Back up now**, **Sign out**.
- [x] **Step 3: The nudge** — Wallets, when `transactions.length > 0 && !signedIn && !nudgeDismissed`: one card, **Sign in** and **Later** (remembered).
- [x] **Step 4: Verify** — `npm run typecheck`, `npm test`, web build with no client ID: the row reads "not configured", no blank browser.

---

### Task 8: Gates, docs, PR

- [ ] `cd app && npm test && npm run typecheck && npx tsc --noEmit --noUnusedLocals --noUnusedParameters`
- [ ] `npm run build:web`, then the `allfold-verify` console probe and a contrast pass on the new cards.
- [ ] AGENTS.md module table gains `firstRun.ts`, `googleAuth.ts`, `driveBackup.ts`; re-read the Onboarding section against the code.
- [ ] Commit, push, update PR #112 with the flow and the Google client ID prerequisite.
