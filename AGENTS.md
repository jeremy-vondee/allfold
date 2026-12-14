# AGENTS.md — Allfold

Project memory for future sessions. Keep this current: when a decision is made,
a trap is found, or a rule changes, record it here in the same commit.

Read this before changing anything structural. **Locked decisions** and **Traps**
are the two sections that cause real damage if ignored.

**Every session also follows `.agents/WORKING-AGREEMENT.md`** — think before
coding, minimum code, surgical changes, a verifiable goal, and the memory habit.
It binds human and agent alike; the root `CLAUDE.md` points here for tools that do
not read this file.

## What this is

Allfold — a multi-currency wallet + investment tracker, built as an installable
PWA first and then for the App Store and Play Store from the same codebase.
Private repo `jeremy-vondee/allfold`.

It is built for **anyone** managing money across several currencies and accounts,
not for one person. Jeremy is the first user and the product owner; he is not a
mobile developer, so explain decisions in plain language, define tooling terms,
and never assume he knows what a command does. Requirements arrive incrementally,
driven by him using the app and reporting what looks wrong. When he reports a
bug, his description is usually accurate and the cause is usually one step away
from where he saw it.

**When a new instruction arrives mid-task, queue it — do not stop and switch.**
Finish the work in flight, then pick the queued item up. He sends requirements in
bursts and expects them collected, not interleaved.

**Do not add sub-texts unless Jeremy asks for one.** A label, a figure and a
control stand on their own: no grey hint under a label, no helper sentence under
a card, a control or a list, no line explaining a section, no "why" note. Hints
have been removed twice for exactly this (the term page's stat rows, the invoice
filter's "Showing NGN only"), so a new note is something to justify, never a
default. Existing sub-texts stay until he asks for them to go.

**Write about the app in the present tense.** Do not frame features as "built
today" or "new": state what the app does. A doc or comment ages the moment it
says "today".

## Locked decisions (do not re-litigate without asking)

- **Name:** Allfold
- **Audience:** anyone with money across several currencies — a general product,
  not a personal tool.
- **Platform:** installable PWA first, then App Store + Play Store from the same
  codebase. Both iOS and Android.
- **Stack:** React Native + Expo + TypeScript. Local SQLite. Offline-first.
- **Budget:** £0. Only free tiers.
- **Currency:** **the user chooses their first currency at onboarding, and that
  becomes their primary.** There is no built-in default. 166 currencies are
  selectable, each its own ledger.
- **Transactions:** manual entry only for now. No bank sync.
- **Investments:** read-only tracking. No order placement. **No broker
  integration of any kind — do not add, mention or reference Trading 212 or any
  other broker.**
- **Pies are optional.** A user may keep an investment wallet with no pie at all;
  when they have none, the pie feature simply does not apply to that wallet and
  nothing pie-related is shown. Pies are created **one at a time**, each reviewed
  before the next.
- **Auth:** Google OAuth (OAuth 2.0 + OpenID Connect / "Sign in with Google").
  **Sign-in is never asked during setup.** It appears where it earns its keep:
  one nudge on Wallets once the ledger holds transactions, and an always-present
  Settings › Account row. Its first job is **sealed backup to the user's own
  Google Drive app folder** (`drive.appdata`, a non-sensitive scope — no Google
  verification review). Sync comes after sign-in, not with it.
- **Security:** the ledger is sealed at rest with a key from the **device
  keystore** (Android Keystore / iOS Keychain) — no passphrase, nothing to set up.
  A lock screen and **auto-lock** remain, and unlocking asks the device for its
  own credential (fingerprint, face, or the device PIN).
- **Backup:** the user can back their data up to **their own Google Drive or
  Dropbox**.
- **Sync:** user-selectable — **auto-sync** (push on change, pull on open) **or
  never sync**. Zero-knowledge E2EE when it is on. **The choice has no screen:**
  the Sync block (row, Off/Automatic chips, passphrase field) was removed from
  Settings › Account at the owner's request, 2026-12-06 — the engine
  (`logic/sync.ts`, `syncClient.ts`, `syncRun.ts`), its three test files, the
  store wiring and the `allfold.syncState` / `allfold.syncPassphrase` keys are
  all intact, so an install that already had it on keeps syncing and one that
  never did stays off. **Do not delete those modules**, and do not describe
  sync as removed: it is unreachable from the UI, not gone.
- **Notifications:** the app notifies on a budget turning **amber**, again when it
  turns **red**, and for **upcoming planned payments**. The user sets the lead
  time per notification (e.g. a day before, an hour before, 30 minutes before).
- **Auto-lock: OFF by default.** The user turns it on (Off / Immediately /
  30 sec / 1 min / 5 min / 15 min); it is their decision to make, because turning
  it on is what makes the app ask for their fingerprint, face or device PIN.
  **The row is six chips under the word "Auto-lock", not a dropdown.** It was a
  `ListPicker` — a bordered box with a search field behind it — which in a card
  of switches read as a form to fill in. Six fixed choices are what `Choice` is
  for (the same control Theme uses), and the filled chip is the state, so the
  card needs no second line saying what is selected.
- **Unlock: two doors — a PIN row and one biometrics switch** (`logic/unlock.ts`).
  Biometrics is the phone's own prompt and covers a fingerprint and a face alike
  (one toggle, because they are one thing to the person using them); the PIN is
  the app's own (`logic/pin.ts`). Biometrics is **on by default**, and the switch
  is the only choice — there is no three-way picker, and turning biometrics off
  with no PIN opens the PIN screen first, because that combination would leave
  nothing to open the app with. The readiness gate is the **device-credential**
  level, not `isEnrolledAsync`: gating on the biometric one left a PIN-only phone
  opening the lock on a tap.
- **The Allfold PIN is a gate, not a second encryption layer.** The ledger's key
  is still the phone's keystore key; the PIN decides who may ask for it. So the
  record is a **verifier, never the digits**: Argon2id with a per-install salt and
  a constant-time compare, under its own key (`allfold.pin.v1`), in the store the
  gate reads before the ledger is open. Four digits, and only four; a single repeated
  digit is refused because 0000 and 1111 are the first guesses anyone makes.
  `pinProblem` returns a **code** (`digits`/`short`/`long`/`repeated`), not a
  sentence, so the screen translates it. Two rules that must hold: **the app locks
  only when at least one door is open** (`locksWith` — a lock screen with no door
  on it would shut the owner out of their own ledger for good, so `lock()` reads
  the switch and the PIN record *from the store* rather than from the render it
  was called in), and a forgotten PIN is never a lost ledger, because the pad's
  corner key returns to the phone's prompt whenever biometrics are on. The pad
  (`ui/PinPad.tsx`) submits on the last digit — the record carries its own
  length — and the creation screen (`screens/PinScreen.tsx`) is choose → confirm,
  with the current PIN asked first when one already exists.
- **The prompt is the platform's own dialog, not a custom one.**
  `ui/biometrics.ts` calls `expo-local-authentication`, which is `BiometricPrompt`
  (androidx.biometric) on Android and `LAContext` on iOS — so the user sees "Use
  fingerprint / Use face" (or the device PIN, which stays allowed as its fallback)
  rather than an Allfold screen pretending to scan. `app.json` declares the plugin
  with `faceIDPermission`, and `ios.infoPlist.NSFaceIDUsageDescription` carries the
  same sentence, because iOS refuses Face ID without it. The Android permission
  (`USE_BIOMETRIC`) comes from the library's own manifest. Anything drawn in the
  app is a *card in front of* that dialog, never a replacement for it.
- **The lock screen draws the doors that exist, and nothing else.**
  - **No PIN, biometrics on → nothing at all.** A full-screen blank `Pressable`
    raises the phone's own dialog (`BiometricPrompt` / LocalAuthentication) as the
    screen appears and again on a tap, and that is the whole lock screen: no mark,
    no title, no card, no pad, no second wording. Anything drawn behind the system
    dialog is a second prompt for a question the phone already asked. The blank
    screen still carries an `accessibilityLabel` (`lock.useBiometrics`), because
    an unlabelled blank page is a dead end for a screen reader.
  - **A PIN exists → the pad** (mark, "Allfold is locked", the digit count, dots,
    keys). While biometrics are also on, the empty cell beside the 0 carries the
    **fingerprint key** (`PinPad`'s `onAlt` / `altLabel`, drawn from
    `ui/Icon.tsx`), so the two doors are one tap apart: the dialog is raised on
    appear, and the key raises it again. With biometrics off the cell stays empty
    — there is nothing else to ask, and a key that leads nowhere is worse than
    none.
  - **No text button, ever.** The card with "Use biometrics" as a line of copy was
    removed and must not come back; the glyph on the pad is the whole affordance.
- **With no door left, auto-lock turns itself off.** `writeSettings` runs
  `doorsAfter(patch, stored)`; when the patch leaves neither biometrics nor a PIN,
  it writes `autoLock: 'Off'` with the patch (and stores it — the write loop
  iterates the patched value, not the caller's). A period the app cannot honour is
  a promise it silently breaks, so the setting says what is true. Removing a PIN
  does **not** turn biometrics back on behind the user's back: `PinScreen`'s
  remove writes `{ pin: '' }` alone, and the toast is `security.noLock` when that
  was the last door. **The Auto-lock row is the picker alone** — no descriptive
  line above it and no state note under it; the choice says what it is, and a
  second sentence restating the same thing is noise the owner asked to lose.
- **A wrong PIN costs a wait, and the count is stored.** `logic/attempts.ts`:
  five wrong PINs are free, the fifth starts a 30 s wait, and every one after
  doubles it up to an hour (`ATTEMPT_LIMIT`, `BASE_WAIT_MS`, `MAX_WAIT_MS`). The
  record lives under `allfold.attempts.v1` and is written through on every
  failure, because a limit a restart clears is not a limit — closing the app is
  the first thing an attacker tries. A correct PIN and a passed device check both
  clear it. The lock screen disables the pad while the wait runs and says how long
  is left (`lock.waitSec` / `lock.waitMin`); the fingerprint key stays live,
  because the phone rate-limits its own door. **Why it exists:** deriving a PIN is
  deliberately fast (`pin.ts`, 8 KiB × 1), so 10,000 guesses at ~6 ms is about a
  minute of script — the limit is what makes the short PIN safe, not the hash.
  The separate "wipe after N attempts" setting is still unbuilt and stays
  optional; this limit never destroys anything.
- **The switch says what it did, both ways.** Turning biometrics on toasts
  `security.lockOn` ("the app locks when you leave it"); turning it off with no
  PIN toasts `security.noLock` ("the app will not lock"). A switch that silently
  changes whether the app locks at all reads as broken.
- **The prompt is raised only while the app is in front of the user.** `lock()`
  runs on `background`/`inactive` — that is the whole point of auto-lock — so the
  lock screen mounts while the phone is showing its home page. Raising the dialog
  there made **the system prompt flash across the home screen** as the user left.
  `LockScreen` therefore checks `AppState.currentState === 'active'` before asking
  and re-asks on the next `active`; a `change` to anything else clears `asked` so
  coming back asks again. **And it waits ~350 ms before asking.** A platform
  reports `active` a moment before the window can host a dialog, so asking on the
  same tick made `BiometricPrompt` drop the request silently: the screen sat blank
  until the user tapped it, which was reported as "the prompt doesn't show till
  you tap the blank page". A tap still asks at once. Any auto-raise added later
  must carry both the foreground guard and the delay.
- **The lock is optional, and "no door" means "no lock" — not "make a PIN".**
  Turning biometrics off with no PIN is a **choice the user is allowed to make**:
  `lock()` refuses to lock when `locksWith` is false, so the app simply never
  draws a lock screen. The switch writes the value and raises a toast
  (`security.noLock`) saying so, because a switch that quietly stops the lock
  would read as broken. It must **not** push the PIN screen — an earlier version
  did, and the owner's answer was unambiguous: "why is turning the bio off asking
  for pin stop that". Do not reintroduce a refusal in `writeSettings` either; the
  gate is the place that decides, not the settings writer.
- **The PIN is four digits, and the copy says so.** `PIN_MIN` and `PIN_MAX` are
  both 4, so the pad takes four and stops, the create screen draws four dots, and
  `security.pinSub` / `pin.chooseSub` say "Four digits…". A range ("four to six")
  was on screen twice — on the row and on the create screen — while the pad
  offered six empty slots and accepted four, so the user could not tell what the
  app wanted. `security.pinLen` ("4 digits to open the app.") still names the
  length once one exists.
- **The PIN's derivation is at the floor, and it runs on the calling thread.**
  `PIN_PARAMS` is 8 KiB × 1 — Argon2's own minimum, ~6 ms — rather than
  `DEFAULT_PARAMS` (19 MiB × 2: ~2.5 s here, several seconds on a phone, which
  made Save look frozen and every unlock stall on the last digit). It is `argon2`,
  **not** `argon2Async`: at this size handing the thread back between chunks costs
  more than the hashing, and on Hermes every yield is a macrotask. Be honest about
  what the cost buys: **nothing much, and that is the point** — four digits is
  thirteen bits, so 10,000 guesses is ~6 hours at 19 MiB × 2 and ~2 minutes at
  this setting; neither is a defence, and the second is a delay the owner does not
  pay. What protects the ledger is the keystore key the PIN never unlocks, plus
  the record in app-private storage. Do not raise the cost "for security" without
  also raising the PIN length, which is the only lever that moves the entropy. The
  record stores the cost it was made at, so an older record still verifies, and
  `Security.unlockWithPin` re-derives it at `PIN_PARAMS` after a successful unlock
  so it heals by itself. Saving a PIN writes `pin` and `unlock` in **one**
  `setSettings` call (`writeSettings` in `AppState`): two writes are two renders of
  every store consumer, and that was felt on the tap.
- **Toasts and notices draw in `Satoshi_400Regular`.** A toast is a passing note,
  not a heading; bold made every confirmation shout. The boxed `Notice` under a
  form (`ui/forms.tsx`) is the same kind of message and is light too — the two
  were bold together and are read as one family.
- **Wipe after failed attempts:** dropped with the passphrase. There is no
  guessing to count when the OS holds the key.
- **Flip to hide:** yes. Motion sensors, foreground only.
- **Themes:** light / dark / **system**, following the **system preference by
  default**. Light and dark remain one tap away in Settings and the choice sticks.
- **Price tracking:** **always on** — it is not a setting the user can turn off.
- **Import:** **multiple files at once.** The app asks what currency each import
  is in, then performs the import. Formats: CSV (with mapping wizard) → QIF → OFX
  → XLSX → JSON.
- **Insight:** the user picks the window — the named periods, **or a custom time
  frame of their own** (e.g. 4 days, 7 days, 2 weeks, 2 years) — and can enter a
  **past date** to compare against.

## Commands

Run everything from `app/` unless stated otherwise.

| Command | What it does |
|---------|--------------|
| `npm test` | 1521 tests, no network. `node --test "tests/*.test.mjs"` also works. |
| `npm run typecheck` | `tsc --noEmit`. No output means clean. Add `--noUnusedLocals --noUnusedParameters` to catch dead imports, locals and parameters (the project holds at zero). |
| `npm run web` | Expo dev server (hot reload) on port 8081. |
| `npm run build:web` | `expo export --platform web` → writes `app/dist/`. |
| `npm run preview` | Rebuilds `dist/` on change **and** serves it on port 12000. The one command to run. |
| `npm run preview:serve` | Serves `dist/` on 12000 with the server watchdog only — no rebuild-on-change. |
| `npm run preview:once` | Serves `dist/` on 12000 via `serve.py` alone, no watchdog. |
| `npm run preview:dev` | Expo dev server on 12001 for work-in-progress (hot reload, dev bundle). |
| `npm run update` | Publish a JS-only change to the installed APK over the air (EAS Update, `preview` channel). No build is spent. See "Over-the-air updates". |
| `node scripts/gen-currencies.mjs` | Regenerates `src/data/currencyMeta.ts`. |


**CI runs all three gates** (`.github/workflows/ci.yml`) on every PR and every push
to `main`: the suite, `tsc --noEmit`, and the unused-code pass. Until it existed,
every "gates are green" claim in a PR was local-only — there was no `.github/` at
all. Two things about it are deliberate:

- **The Test job installs nothing.** The suite imports only `node:` builtins and
  the repo's own files, so there is no registry in the path. That is why it is
  fast, and why a broken dependency cannot change a test result. Do not add
  `npm ci` to it.
- **One test needs a package, and CI must run the suite where packages exist.**
  The `deviceKey` cross-implementation check opens a value with
  `@noble/ciphers` — the cipher a phone uses — so it cannot run without
  dependencies. Until it was fixed it made **every CI run red**: the Test job
  installs nothing by design, so the suite died on `ERR_MODULE_NOT_FOUND` before
  a single assertion, and locally it passed because `node_modules` was there. The
  check that proves a phone-sealed backup opens in a browser was the one thing CI
  could not do, and nobody saw it because a red build was normal.
  It now **skips, printing the reason**, when the package is absent — so the Test
  job is green and honest — and the gate lives in the Typecheck job, which has
  already run `npm ci`: it runs `npm test` as its last step. Verified on a real
  run: the Test job reports `1333 pass, 1 skipped`, the Typecheck job reports
  `1334 pass, 0 skipped` and the cross-check listed as ✔. Do not "fix" this by
  adding `npm ci` to the Test job — that would put a registry back in the path of
  the fast gate.
- **Node is pinned to 24, not a floating major.** The tests import
  `src/logic/*.ts` directly, which relies on native type stripping (default from
  22.18/23.6). A new Node major could change what CI means without a commit.
- `push` is scoped to `main`, so a feature branch alone triggers nothing — a PR
  is what runs CI. Confirmed: a deliberately failing test on a throwaway branch
  failed the Test job while Typecheck stayed green.

### The preview serves a build, so `npm run preview` rebuilds on change

The preview serves `app/dist/`, a **build artifact** — so a source edit is
invisible until `expo export` runs again. `npm run preview` now runs three
children: `scripts/sync-main.mjs` fast-forwards `main` to `origin/main` when that
is safe, `scripts/watch-build.mjs` rebuilds `dist/` whenever a file under `src/`,
`public/`, `assets/` (or `App.tsx` / `index.js` / `app.json`) changes, and
`watch.py` serves it. **Edit a file and the served bundle updates a second or two
later, with no command to remember.** The build is ~2s, so this is near-instant.

This is the answer to the recurring "I don't see my change": it was never the
service worker, and rarely a stale browser cache — it was that merging a PR
changes nothing until the artifact is rebuilt, **and that a merge on GitHub never
updates the local clone**. `sync-main.mjs` covers the second half: it runs in
`--loop` (every 20s) and only ever fast-forwards, and only when the branch is
exactly `main` and `origin/main` is strictly ahead. A diverged branch, the wrong
branch or an offline fetch are skipped with the reason printed to the log; it
never merges, rebases, stashes, checks out or pushes. A dirty tree is **not** a
blanket skip — `git merge --ff-only` already refuses to overwrite a locally
modified file and changes nothing when it does, so unrelated work in progress
does not block the sync (a blanket check would stall it the whole time anything
is uncommitted). So a merged PR reaches the preview on its own, without a
`git fetch` anyone has to remember. Launch it detached —
`setsid npm run preview >/tmp/preview.log 2>&1 &` — then confirm a `200`. The
watcher ignores `dist/` itself (watching it would feed the build back into
itself), and collapses a burst of saves into one rebuild.

Two things it does **not** fix, both inherent: the **service worker** caches the
bundle for offline use, so a hard reload (Ctrl/Cmd-Shift-R) is still occasionally
needed; and a native module (SQLite) is simply not in the web bundle. For in-progress work where even a 2s rebuild is in the way, use
`npm run preview:dev` on 12001 — Expo's dev server, hot reload, no build. It
rewrites `tsconfig.json` on start unless `EXPO_NO_TYPESCRIPT_SETUP=1` is set
(the script sets it), and serves a dev bundle, so it is not what ships.

### `npm run update` overwrites `dist/`, so rebuild the web build after an OTA

`npm run update` is `expo export` for the native channels (EAS Update). It writes
into the same `dist/` the preview serves, so after it the folder holds
`_expo/static/js/{ios,android}` and **no web bundle** — the preview then serves an
`index.html` pointing at a JS file that is not there. The page is blank and the
watcher will not fix it: it only rebuilds when a *source* file changes, and
nothing changed. Run `npm run build:web` after every OTA, then check the preview
again. (Seen 2026-11-29: the app was verified, the OTA published, and the preview
was blank until the web export was re-run.)

### The preview link is port 12000 — serve there or the proxy 502s

The workspace exposes two proxied hosts, each mapped to **one fixed port**:

| Public host | Must be served on |
|---|---|
| `https://work-1-zimmrclfluiinzut.prod-runtime.all-hands.dev/` | `12000` |
| `https://work-2-zimmrclfluiinzut.prod-runtime.all-hands.dev/` | `12001` |

Serving on any other port gives a **502 Bad Gateway** — the proxy has nothing to
forward to. A dead or restarted server does the same, so re-check with
`curl -s -o /dev/null -w "%{http_code}" http://localhost:12000/`; `000` means
nothing is listening.

`npm run preview` runs the `main` sync loop, the build watcher and a **server
watchdog** (`app/watch.py`) that keeps `serve.py` up: if the server exits or is
killed, the watchdog relaunches it about a second later, so the preview heals
instead of 502ing until someone notices. Launch it detached —
`setsid npm run preview >/tmp/preview.log 2>&1 &` — so it outlives the shell that
started it, then confirm a `200`. The watchdog survives a killed child, not a
workspace restart: after one, relaunch it. To serve without rebuilding on change
(rare — a static look at the current `dist/`), use `npm run preview:serve`; for
the server with no watchdog at all, `npm run preview:once`.

The watchdog never spawns a second server: if the port already answers, it waits.
That makes a duplicate launch harmless, and lets a by-hand `serve.py` keep its
port. The runner starts each child in its own process group, so stopping it
(`Ctrl-C`, or `pkill -f scripts/preview.mjs`) takes the whole tree down — the
watcher, the watchdog **and** the `serve.py` the watchdog spawned — rather than
orphaning a server that still holds the port.

Serve the built app with `npm run preview` (`app/serve.py`), never plain
`python -m http.server`. Plain `http.server` lets the browser cache `index.html`,
which then keeps loading an old JS bundle after `npm run build:web` — a change
appears not to land when it is really just cached. `serve.py` sends `no-store`,
so a reload always picks up the current bundle.

## Over-the-air updates — how a fix reaches the phone without a build

The free EAS plan allows **15 Android builds a month**, which is not enough for
a loop this fast. **EAS Update is the answer, and it is on the same free plan**
(1,000 monthly active users; this app has one). Once an APK carries
`expo-updates`, any change that is *only* JavaScript ships straight to the
installed app: `npm run update` (which is `eas update --branch preview --auto`)
publishes the current bundle to the `preview` channel, and the app fetches it on
next launch. No build, no quota, no reinstall.

What that needs, all of it already in place:

- `expo-updates` in `app/package.json`.
- `app.json`: `updates.url` (`https://u.expo.dev/<projectId>`),
  `updates.checkAutomatically: "ON_LOAD"`, and
  `runtimeVersion: { policy: "appVersion" }`.
- `eas.json`: a `channel` per build profile (`preview` → `preview`).

**A build is only needed when native code changes** — a new native module, a
permission, an icon, a config plugin. Everything in `src/` alone is an update.

**The trap: `runtimeVersion` follows the app version.** Under the
`appVersion` policy an update only applies to an APK built from the same
`version`. So do **not** bump `version` for a JS-only change — bump it for a
native change, build once, and keep the version steady while updating on top.
Bumping it silently cuts every installed copy off from the update stream, which
looks exactly like "the fix did not arrive".

`updates.checkAutomatically: ON_LOAD` means the new bundle arrives on the *next*
launch after a publish, not mid-session. `fallbackToCacheTimeout: 0` keeps a
cold start instant instead of waiting on the network for an update.

## Repo layout

| Path | Holds |
|------|-------|
| `app/` | The real application. Expo + TypeScript + React Native Web. |
| `app/src/screens/` | One file per screen. |
| `app/src/logic/` | Money, conversion, rates, quotes, mutations, persistence. Pure, no UI — this is the tested part. |
| `app/src/ui/` | Shell (status/app/tab bars), shared components, charts, theming. |
| `app/src/state/` | `AppState.tsx` (the one store) and `nav.tsx` (tab + pushed routes). |
| `app/src/data/` | `demo.ts` (two seeds: `demoData()` and `stressDemo()`), `currencies.ts`, generated `currencyMeta.ts`, `icons.ts`, `categorySuggestions.ts`, `walletTemplates.ts`. |
| `app/public/` | Files copied verbatim into the web build root: `index.html` (the Expo template plus the service-worker registration and the periodic-sync request), `manifest.json` (PWA), `sw.js` (offline cache + the background rates refresh), and stable icon URLs. |
| `app/tests/` | 1521 tests across 86 files, `node --test`, no network. |
| `prototype/` | Phase 0 design reference. Static HTML/CSS/JS, no build step, no dependencies. |
| `design/logo/` | Logo source (`make_logo.py`) and generated SVG marks. |

Conventions:

- Keep commits small and focused. Never commit secrets (`.gitignore` covers the
  usual suspects).
- **No third-party scripts anywhere** — each one is an XSS foothold in a finance
  app.
- New rules go in `logic/`, not in a screen. A screen is not a guard: if a rule
  matters, the mutation enforces it too.
- **Keep the tree free of dead code.** The project holds at zero unused imports,
  locals, parameters and exports: `tsc --noEmit --noUnusedLocals --noUnusedParameters`
  is clean, and no exported symbol is unreferenced. When you remove a feature,
  remove what it left behind — an orphaned export, a style key nothing reads, an
  asset no code imports (the bundle only ships `assets/icon.png`; a folder of
  images no `require` reaches is dead weight, not a fallback).

## Frameworks — considered and settled

Jeremy asked what could speed the work up. The stack stays React Native + Expo
(locked above). This is the list of what was compared, so a future session does
not re-open it. Versions checked 2026-11-06.

**Inside the stack** — the low-ceremony pick-one choices for a solo,
non-mobile developer. These are the *settled* answers, not yet all adopted:

| Need | Chosen | Alternatives |
|------|--------|--------------|
| Navigation | Expo Router (58.x) | React Navigation |
| Styling | NativeWind (4.x) | Tamagui, gluestack, plain StyleSheet |
| Database | expo-sqlite (58.x) + Drizzle (0.45.x) | WatermelonDB, Realm |
| Server data | TanStack Query (5.x) | SWR |
| App state | Zustand | Jotai, Redux Toolkit |
| Charts | victory-native / react-native-svg | Skia, gifted-charts |
| Forms | react-hook-form + zod | — |
| Tests | Jest + RNTL, Maestro for flows | — |

**Whole frameworks** — all active as of 2026-11-06 (verified via GitHub API, not
from memory). Star counts are a liveness signal, not a quality one:

| Framework | Language | Stars | Licence |
|-----------|----------|-------|---------|
| Flutter | Dart | 181k | BSD-3 |
| React Native | C++/JS | 127k | MIT |
| Tauri | Rust | 113k | Apache-2.0 |
| Dioxus | Rust | 40k | Apache-2.0 |
| egui | Rust | 32k | Apache-2.0 |
| iced | Rust | 32k | MIT |
| Quasar | JS/Vue | 27k | MIT |
| NativeScript | TS | 26k | MIT |
| .NET MAUI | C# | 23k | MIT |
| Compose Multiplatform | Kotlin | 19k | Apache-2.0 |
| Framework7 | JS | 19k | MIT |
| Capacitor | TS | 17k | MIT |
| Lynx | C++ | 15k | Apache-2.0 |
| Uno Platform | C# | 10k | Apache-2.0 |
| Onsen UI | JS | 9k | none listed — last push Jun 2026, slowing |
| Skip | Swift | 3k | Apache-2.0 |

Only two were ever realistic alternatives: **Flutter** (different language, full
rewrite) and **Capacitor** (wrap the existing web app, reuse 100% of the design).
Jeremy chose to keep the locked stack, so both are rejected.

**Why the split matters:** roughly 60% of `app.js` is logic with no markup
(money, currency, forecast, portfolio) and ports as-is; about 40% is HTML strings
that become components. The framework choice therefore does not affect the
majority of the work — the money logic is portable either way.

## Can a native app be previewed in this workspace?

**Yes — proven, not assumed.** Tested 2026-11-06 with a throwaway Expo app.

The workspace proxy exposes a fixed port (12000), and `serve.py` serves static
files there. A React Native app previews the same way, because Expo can compile
to a static web bundle:

    npx expo export --platform web     # writes dist/ (index.html + JS bundle)

Serve that `dist/` and it renders in the browser. Verified end to end: the bundle
built, mounted React, and **responded to a tap** — a counter went 0 → 2 with no JS
errors. So the app can be shown in a browser at every step, not only on a device.

Two things that are **not** possible here, and need a device or a cloud build:

- **No Android emulator.** `/dev/kvm` does not exist, so there is no hardware
  acceleration. An emulator would crawl or fail outright.
- **No iOS simulator.** That needs macOS, which this is not.
- **Native modules do not run in the web preview.** SQLite and anything else
  behind a `.native.ts` file are simply not in the web bundle, so the browser
  preview shows the *web* path and proves nothing about the device one. Those need
  a physical device — and a preview APK, because Expo Go cannot carry a native
  module it does not bundle. The pure logic behind them is tested against fakes
  instead.

So the loop is: build for web, preview in the browser, and check real native
behaviour on a physical device via Expo Go (`npx expo start`, scan the QR).

Two gotchas found while testing:

- `package.json` `main` must point at an entry that calls
  `registerRootComponent(App)` (Expo's default `index.js`). Pointing `main`
  straight at the component file builds fine but mounts **nothing** — the page
  stays blank and the only clue is the `<noscript>` text.
- Both work ports are usable: 12000 → `work-1-...`, 12001 → `work-2-...`. So the
  web preview and a native dev server can run side by side.

### EAS — the project, the profiles, and what the robot may do

`app/app.json` carries `owner: jeremyvondees-team` and `extra.eas.projectId`
(`accc9a13-32a8-4409-aff0-6d198af222be`), so the project is
`@jeremyvondees-team/allfold`. `app/eas.json` holds three profiles —
`development` (dev client, internal distribution, APK), `preview` (internal,
APK) and `production` (`autoIncrement`) — and `expo-dev-client` is a dependency
because a development profile without it has nothing to load the JS into.

The account's token is a **robot** ("Openhands") with the **Developer** role, so:

- `eas init --force --non-interactive` creates and links the project, but it
  **cannot upload the project icon**: the icon step fails with
  `Entity Not Authorized` (a robot has no profile-image upload session). The
  link itself succeeds; the icon on expo.dev stays blank.
- An Android keystore is generated **in the cloud** — there is no local
  `keytool` here — and is stored on EAS. That account now holds the only copy of
  the signing key, so it is not disposable.
- A development build's QR installs an **APK**; the QR from `npx expo start` is
  Expo Go and cannot carry a config plugin or a background-mode entry. They are
  not interchangeable.

From `app/`, with `EXPO_TOKEN` set:

    npx eas-cli build --platform android --profile development --no-wait
    npx eas-cli build:view <build-id>

## Verified research (do not redo)

- **Yahoo Finance blocks browser requests** — no CORS headers, so it cannot be
  read from a PWA directly. Answered by `app/workers/yahoo-quotes/`: a Cloudflare
  Worker the user deploys, which is now the primary quote feed (see "Prices come
  from Yahoo first" above).
- **Free data sources that DO work from a browser** (verified
  `access-control-allow-origin: *`): Twelve Data (800/day, 8/min, free key),
  Finnhub (60/min, free key), CoinGecko (crypto, no key), Frankfurter (ECB FX, no
  key), exchangerate-api / api.exchangerate.fun (FX, no key).
- **Alpha Vantage free tier is only 25 requests/day** — too low to use.
- **True live streaming is not free.** Poll every 1–5 min; looks live for personal
  use.
- **Google Drive `drive.appdata` scope is NON-SENSITIVE** — no Google verification
  needed. Dropbox has an equivalent "App Folder" scope. iCloud/CloudKit JS is
  painful in a PWA — defer to native.
- **Cloudflare Workers free:** 100,000 requests/day, no per-second limit.
- **Turso free:** 100 databases, 5 GB, 500M reads/month.
- **`DeviceMotionEvent.requestPermission()`** requires HTTPS and an iOS user
  gesture.
- **PWA limits:** no Secure Enclave/Keystore, IndexedDB not encrypted at rest by
  default. Native is needed for hardware-backed keys.
- **QIF is an open spec**; support it alongside CSV.
- **OFX is what banks emit** (Open Financial Exchange). Two shapes in the wild:
  the old SGML form (`OFXHEADER:` block, tags opened but never closed) and the XML
  form. Read both by taking each tag's text up to the next `<`.

## GitHub / tooling gotchas

- The `GITHUB_TOKEN` is a **fine-grained PAT with admin on existing repos but
  CANNOT create repositories** (`403 Resource not accessible by integration`).
  Jeremy must create new repos in the GitHub UI; then push with the existing
  token.
- **The token embedded in the `origin` URL is stale** — git prompts for a password
  on push. Push with the live token instead, without persisting it:

      GIT_TERMINAL_PROMPT=0 git push -u \
        "https://${GITHUB_TOKEN}@github.com/jeremy-vondee/allfold.git" <branch>

  That records the token-bearing URL as the branch's upstream, so repoint it
  afterwards: `git config branch.<branch>.remote origin`.
- Git identity defaults to `openhands <openhands@all-hands.dev>`. Add
  `Co-authored-by: openhands <openhands@all-hands.dev>` to commits.

---

# The app (`app/`)

## Module layout

- `src/logic/money.ts` — conversion and formatting. Pure; rates passed in, never
  imported.
- `src/logic/rates.ts` — live FX fetch/normalise/cache. **The inversion happens
  here and only here.**
- `src/logic/ratesDb.ts` — the native rate cache (SQLite, `expo-sqlite`) and the
  background refresh it runs. Pure: the database handle is passed in, so it is
  tested against a fake. `.native.ts` opens the real database; see the rates
  bullets under Conventions.
- `src/logic/ratesRuntime.ts` / `.native.ts` — the platform split for the rate
  cache. Metro picks the file; the store imports one name. The web copy uses
  Cache Storage (the service worker owns the closed-app refresh); the device copy
  uses SQLite and registers **no** background task — see the trap below.
- `src/logic/quotes.ts` — market-data seam: `fetchQuotes`, `searchSymbols`,
  `priceOf`, freshness. Same rules as `rates.ts`.
- `src/logic/finance.ts` — totals and aggregations. Pure; takes a `FinanceData`
  snapshot.
- `src/logic/mutate.ts` — every add/edit/delete, pure, returning `Result`.
- `src/logic/import.ts` — file reading for import: CSV parsing, header→column
  guessing, and QIF, OFX and JSON parsing, each turning a file into the rows an
  import would create. Pure and DOM-free; the screen reads the file at the edge
  and hands the bytes in. `detectFormat` picks CSV, QIF, OFX or JSON from the
  file's own contents. `DataTable` (headers + rows) is the shape the CSV, Excel
  and JSON paths share, so `buildImport` and the mapping wizard serve all three.
  `guessMapping` reads the direction column **before** the money-out/money-in
  pair, and the pair **before** the single signed `amount` column, so a file whose
  only amount column is named "Debit Amount" is read as a debit rather than
  swallowed by the broad amount hint, and a single "Debit/Credit" column (which
  `/^debit/i` also matches) is claimed as the direction column rather than as a
  half-set debit. `take` skips columns already claimed *inside* its pattern loop,
  so the debit search falls through to a later pattern instead of stopping. The
  direction names accepted are `Type`, `Debit/Credit`, `Dr/Cr`, `Direction`,
  `Transaction type`, `Income/Expense`, `Money In/Out`, `In/Out` and
  `Deposit/Withdrawal`, in either order and with or without the slash. A `type`
  column signs an all-positive amount column — without it a file that writes every
  amount positive and puts the direction in a column imports as all income. Only a
  value `parseDirectionSign` recognises is applied, so a "Type" that is really a
  card type is left alone. The mapping also carries **per-row `currency` and
  `account` columns**: a Wallet-by-BudgetBakers export names both on every row, so
  one file can hold pounds in a bank account and cedis in a cash account.
  `buildImport` reads each row's own currency (only a code the app knows) and
  account name, and `groupImport` splits a file's rows into one group per
  account, in the order the accounts first appear in the file. A group whose
  account the user already has (matched by name **and** currency) reuses it; the
  rest are created by the import. A file with neither column gives one group, the
  common single-account case. A `note` column is used as the payee when the payee
  cell is blank — a Wallet export often leaves the payee empty and puts the useful
  text in the note.
- `src/logic/xlsx.ts` — reading an Excel workbook (.xlsx). An .xlsx is a ZIP of
  XML, so this is the one importer that reads **bytes**: it unpacks the archive
  with the platform's own `DecompressionStream` (no dependency) and turns each
  sheet into a `DataTable` the CSV path then handles. Handles shared strings,
  inline strings, styled serial dates, and both the 1900 and 1904 date systems.
- `src/logic/store.ts` — the dataset: stored↔domain conversion, minor units,
  validation, seed, load/save. **The only file that converts to minor units.**
- `src/logic/backup.ts` — export and restore: wraps a dataset in the backup
  envelope (`buildBackup`), reads one back (`readBackup`), names the file
  (`backupFilename`) and counts what is in it (`backupCounts`). It reuses the
  store's own `toStored`/`parseStored` round-trip rather than inventing a second
  format, so a backup and the saved dataset can never disagree. `BackupSource` is
  `Parameters<typeof toStored>[0]`, so the two cannot drift.
- `src/logic/samples.ts` — the **downloadable sample files**, one per import
  format plus a sample backup. Built here rather than shipped as blobs, from the
  same generators the tests read, so a sample cannot drift from the reader that
  has to accept it: the CSV is a bank export with a money-out column, the QIF
  carries category paths, the OFX is the SGML shape most banks write, the workbook
  is assembled as real bytes (a ZIP of XML) with a styled serial date and a second
  sheet, and the JSON has records whose keys disagree. Pure and DOM-free; the
  screen turns a sample into a download, and `tests/samples.test.mjs` turns each
  one back through its own reader and asserts it imports.
- `src/ui/download.ts` — handing a file to the user on the web, once for both
  screens: `saveFile` (bytes) and `saveTextFile` (UTF-8 text). Web-only by nature;
  returns false off the web so the caller can say so rather than appear to work.
- `src/ui/SampleFiles.tsx` — the sample files as UI, shared so the two places that
  show them cannot drift: `useImportSamples()` builds the list once,
  `SampleDownloadRow` is one row with its Download link, and `TrySampleCard` is
  the whole card. Shown on the import screen, and on the Wallets home screen while
  the ledger is still empty — so a first-time user can download a file and open
  Import without hunting through Settings.
- `src/logic/storage.ts` — the `KeyValueStore` interface and the pure readers
  (`readBool`, `readNumber`, `readChoice`, `readJson`, `writeJson`). Backend-free:
  both platforms share it.
- `src/logic/storageRuntime.ts` / `.native.ts` — **the backend split.** Web keeps
  `localStorage` (a memory store where the browser refuses it); a device uses
  SQLite. Metro picks the file, so callers import `defaultStore` and never ask
  which platform they are on — the same shape as `ratesRuntime`.
- `src/logic/firstRun.ts` — **where each first-run answer lands.**
  `landingFor(choice)` returns `{ push, seedSample, createWallet }`, and
  `firstEntryFor(currency)` gives the example the first-entry form opens with,
  scaled to the currency's decimals (3.20 is a coffee; 3 yen is not). Pure and
  tested, so the setup screen cannot invent a fifth landing.
- `src/logic/googleAuth.ts` — **the testable half of Google sign-in.** It builds
  the authorize URL (PKCE, `access_type=offline`, `prompt=consent`) and exchanges
  or refreshes the code, against an injected `fetchImpl`. The scopes are `openid`,
  `email` and `drive.appdata` — the app-folder scope, which Google classes as
  non-sensitive, so no verification and no access to the rest of the user's Drive.
  `prompt=consent` is not decoration: without it Google issues no refresh token on
  a repeat sign-in, so the backup would work once and die an hour later.
- `src/logic/driveBackup.ts` — **the backup in the user's own Drive.** One file
  (`allfold-backup.json`) in `appDataFolder`: the first upload POSTs, every later
  one PATCHes that id, because a folder of copies leaves the user guessing which
  one is theirs. Pure; the bytes are `logic/backup.ts`'s envelope, so a Drive copy
  and a downloaded file are one format with one validator, and either restores
  through either door.
- `src/ui/auth.ts` — **the platform half of sign-in.** `expo-auth-session` opens
  the consent screen; the token goes to `SecureStore` on a device and
  `localStorage` on the web, which has no keystore and should not pretend to.
  `freshAccessToken()` refreshes when it can. A build with no
  `extra.googleClientId` refuses in a sentence — "Sign-in is not configured on
  this build." — rather than opening a blank browser and saying nothing.
- `src/logic/diagnostics.ts` — **the technical half of a failure.** A message on
  screen has to fit on a phone, so it cannot also carry the HTTP status, the
  symbol with no price or the archive part that was too large. Those go in
  `Error.cause` and land here, under `allfold.diagnostics` (its own key, never
  part of the dataset — the log must stay readable when the ledger is what failed
  to load). Bounded at 200 lines, written through on every entry, and cleared by
  the wipe. Read from Settings › DIAGNOSTICS, which saves it as a text file.
- `src/logic/storageDb.ts` — the SQLite key/value store, pure: the handle is
  passed in, so it is tested against a fake (`tests/storageDb.test.mjs`) exactly as
  `ratesDb.ts` is. One `kv` table, `INSERT … ON CONFLICT DO UPDATE` for a write.
  **The seam is synchronous on purpose** (`openDatabaseSync`/`getFirstSync`):
  `loadData` runs in a `useMemo` during render, so the ledger must be readable on
  the first paint, and an async store would mean a loading state and a blank first
  frame. Web SQLite could not meet that (its worker needs `SharedArrayBuffer` and
  COOP/COEP headers, which the preview does not send), which is why web keeps
  `localStorage`. The two differ in where the bytes are, never in the interface.
- `src/logic/notify.ts` — **what to notify about, and when.** Pure and clock-free:
  `budgetState(spent, limit)` names a budget `ok`/`amber`/`red` at the same 85%
  line the bar uses, `duePlanned` finds payments inside the lead time, and
  `noticesFor(data, settings, now)` returns the notices due. Each notice's `key`
  is derived from its *state* (`budget:b2:amber`, `planned:p1:2026-11-10`), so a
  notice is raised once and raised again only when the state changes — that is
  what makes "once on amber, again on red" fall out of the data, not a timer.
- **The OS notification is the one channel, and it opens where it points.** A
  notice arrives in the phone's notification bar and is acted on there, once per
  state change (`deliver` remembers the key). `ui/NoticeSheet.tsx` and the
  `notices` / `dismissNotices` state are gone — a second copy inside the app was a
  reminder of a reminder. Each notice carries a `route` (`logic/noticeRoute.ts`,
  `kind:id`), so a tap lands on the budget, payment, goal or holding it names,
  never on the front door; the cold-start response is replayed and de-duplicated
  in `ui/noticeTaps.ts`. The budget body says what was spent, against what, the
  money left or over and the share used — it is read with the app closed, and a
  bare amount has no scale beside it.
- **The notification-tap listener lives above the lock gate.** `useNoticeTapListener`
  is mounted in `Gate` (`App.tsx`), outside `Security`'s unlocked branch, and parks
  the route for `useNoticeTaps` in `Root` to consume. A tap arrives when the app is
  backgrounded — which is when auto-lock has already unmounted everything below the
  gate — so a listener living in `Root` is gone at exactly the moment it is needed.
  The route is logged (`notice-tap`) so Settings › DIAGNOSTICS says whether the tap
  arrived, and the opened notification id is remembered so the cold-start replay
  opens each notice once instead of on every launch.
- **A reminder handed to the OS ahead of time counts as told.** `syncScheduled`
  gives a future payment to the OS and writes its key into the told set
  (`toldAfterScheduling`), and nothing is removed from that set when the reminder
  leaves the plan — it leaves *because it fired*, and un-telling it there is what
  produced two identical banners a minute apart.
- **The gesture is the flip *down*, and each one toggles.** Arriving face down
  hides, arriving face down again shows. Turning the phone over does nothing by
  itself — it only re-arms the latch — because the user repeats one gesture and
  the state must never disagree with it. `onFaceDown` therefore toggles from
  `hiddenRef`, with no "was it already hidden / did the flip own it" checks:
  every such check was a way to get stuck, which is exactly how the feature read
  as broken. `flipAllowed` ignores a second flip for `FLIP_COOLDOWN_MS` (350ms),
  because the phone crosses the threshold twice while being turned and without
  it the figures hid, showed and hid again inside a second.
- **Flip to hide defaults on.** It is a product decision, not a preference to
  discover, so `readBool(kv, K.flipHide, true)`. A device with no motion sensor
  says so in Settings (`flipSensorMissing`) rather than leaving a switch that
  silently does nothing.
- **Settings carries the flip switch and nothing else about it.** The live sensor
  readout ("Sensor: face down (−0.98 g)") and the "Hide figures now" row were
  removed at the owner's request: the eye in the top bar already hides the
  figures, and the readout was a diagnostic in a place a user reads as settings.
  `flipSensorMissing` still exists, and still says on the switch itself why a
  flip does nothing on a device with no motion sensor — that is the note, not a
  second control.
- **Text goes through `t()`, never a literal a user reads.** `logic/i18n.ts` holds
  one catalogue per language — English, French, Spanish, German, Italian,
  Portuguese, Dutch, Japanese — and `ui/useT.ts` reads the stored
  `settings.language`, so a switch re-renders at once. **A language's name is
  written in the language the app is speaking** (`languageName(ui, code)`), so a
  Dutch user reads "Frans, Duits, Spaans"; the page marks the one in use with a
  tick and says nothing else about the rest. A key is a sentence, not a
  word, so a language can reorder it; placeholders are `{name}`. `translate`
  falls back to English, and `tests/i18n.test.mjs` fails on a missing key, a
  blank one, or a translation that is a copy of English beyond the handful of
  words that genuinely coincide. The navigation, the app bar labels and the whole
  Settings surface are translated; the rest of the screens still hold English
  literals and move onto keys one screen at a time — a new screen should start
  from `t()` rather than add to the backlog.
- **The app bar carries a title and nothing under it.** Every screen used to
  have a second line ("Currencies, theme, security", "Each currency is its own
  ledger"); the owner removed them all, so `AppBar`/`Screen` take no `sub` and
  `TAB_TITLES`/`PUSHED_TITLES` map a route to a bare string. Do not reintroduce a
  subtitle prop — a one-line explanation belongs in the body, where it can wrap.
- **A switch must carry `aria-checked`, because react-native-web ignores
  `accessibilityState.checked`.** Every toggle announced itself as a switch with
  no on/off state on the web build — `role="switch"` plus
  `accessibilityState={{ checked }}` renders no `aria-checked` attribute, so a
  screen reader read "Encrypt backups, switch" and stopped. Both switch
  components (`ToggleRow` in `ui/settingsRows.tsx`, `Toggle` in
  `ui/components.tsx`) now pass `aria-checked` as well; React Native reads that
  prop too, so the device path is unchanged. Verified by ARIA snapshot:
  `switch "Encrypt backups" [checked]`. `tests/a11y.test.mjs` has a sibling for
  roles; check the snapshot, not the prop name, when adding a control.
- **Settings › Account carries no sub-texts, and its chips are dense.** The
  owner removed the line under Import, Export, Clear all data, Reset to demo
  data and Automatic backup, and asked for the chips on that page to be shorter.
  `Chip`/`Choice` take `dense` (36px instead of 48) for exactly that page; do not
  make it the default — the chips in a form are the form's own controls and were
  left alone. `ReadOnlyRow.sub` and `DangerRow.sub` are optional so a row can be
  a title alone, and a `DangerRow` without one takes `pickRowBare`
  (`paddingVertical: 16`) because otherwise it collapses to a single tight line
  where the missing sub-text used to give it height. `autoTitle` carries
  `marginBottom: 12`, because a chip's negative `marginVertical` otherwise pulls
  it up over the title: measured, the gap was **−4px** before that margin and is
  8px after.
- **A settings row that opens a page carries a line icon in a tile.** `ReadOnlyRow`
  takes `icon` (`ui/Icon.tsx`: `sun` theme, `bell` notifications, `globe`
  language, `lock` security, `hash` shorten figures, `user` account). A row that
  only reports a state has none, because a tile reads as "this opens". The icons
  are drawn in the same 1.8px line style as the tab bar's, not emoji.
- **The fifth tab is More, and it is three doors: Goals, Invoices, Settings.**
  `screens/MoreScreen.tsx` is a card of three `ReadOnlyRow`s — `target`,
  `invoice` (added to `ui/Icon.tsx` for this), `settings` — each pushing its page
  (`goals`, `invoices`, `settings`). The tab's own glyph is **drawn**, three tiles
  and a plus in the same 1.8px line style as the rest of the set: a third-party
  PNG would be a network fetch in an offline-first finance app, a licence to
  honour, and a colour the theme could not tint. The rows carry **no sub-text**: the page
  behind each one says what is in it, and a sentence on the row would restate the
  destination. More replaced the Settings tab, which was already an index; a
  second index inside it would be a page of doors to doors.
- **Goals and Invoices are pages of their own because Budgets was stacking
  seven lists.** `screens/GoalsScreen.tsx` holds the goal cards, the pause
  footer, the pause history links and the join-a-goal link;
  `screens/InvoicesScreen.tsx` holds both halves — owed to you and you owe, with
  their per-currency filter cards. The Budgets tab keeps the two things that
  answer "how is this month going": the monthly caps and the planned payments.
  Splitting them did not change a rule: invoices are still never netted, a
  currency card still filters its own section only, and every list still renders
  through `CappedList` (`tests/listCaps.test.mjs` asserts the caps against the
  new screens by name).
- **Settings is an index, and most sections are a page.** Notifications, Language,
  Security and Account are rows with a title and one line saying what is behind
  them, and each ends in a `›` rather than the word "Open" — a chevron is what
  says "this opens", and the word is what a button says. The controls live on the
  pushed pages (`screens/NotificationsScreen.tsx`, `LanguagesScreen.tsx`,
  `SecuritySettingsScreen.tsx`, `AccountBackupScreen.tsx`, routes of the same
  names).
- **Two of the preferences open in place, and their pages are gone.** Theme and
  Shorten figures are `AccordionRow`s (`ui/settingsRows.tsx`): the row carries the
  title and the current value, the chevron turns down when open, and the control —
  three theme swatches, or an Off/On pair — appears under it. It takes the same
  `icon` tile a `ReadOnlyRow` does (sun, hash): a disclosure is still a place you
  open, and losing the tile made the two rows read as a different kind of thing
  from the two beside them. **Theme's three choices are chips with a glyph and
  its word** (`sun` / `moon` / `device`, added to `ui/Icon.tsx`; `Chip` and
  `Choice` take an optional `icon`), and both accordions use `dense` — the same
  36px chip the Account page's Automatic backup uses. Circles were tried and the
  owner asked for the word back: a glyph alone leaves three unlabelled marks.
  **An open accordion owes the next row two things: a hairline and air.**
  `AccordionRow`'s panel carries `borderTopWidth: hairline` in `p.border`, plus
  `paddingTop: 14` / `paddingBottom: 18`, so the control sits in its own band
  between two rules instead of butting against the row above or the divider
  below. Both were reported as one thing ("add spacing down when open and there
  should be a thin divider").
  **The Currencies card is primary → hairline → secondary.** The primary row is
  a `surface2` tile with **no border** — an outline read as a selected choice
  rather than a label — and beneath a `StyleSheet.hairlineWidth` rule the
  `Secondary` block lists every other active ledger, each with a `✕`. The ✕ is
  the only control on a secondary row (the row itself is not pressable; a ledger
  is opened from Wallets), so there is no pressable-inside-pressable.
  **A currency holding money asks before it goes, and the ask destroys.** The ✕
  is one tap when nothing is filed in that currency (`removeCurrency`, the tab
  only). When accounts exist it swaps the row for `settings.deleteCurrencyAsk`
  with a ghost **No** and a **danger** *Yes, delete*, and yes runs
  `deleteCurrency` — the cascade in `logic/mutate.ts`, not a tab removal. A
  ledger tab is the only door to its accounts, so removing one without its
  records would hide them and leave every total short; the confirm is the guard,
  the mutation is the enforcement. It deletes that currency's accounts,
  transactions, holdings, trades, transfers with a leg in them, planned
  payments, invoices and goals (and their contributions), plus every wallet
  pinned to it that holds nothing else. Budgets carry no currency and stay. The
  primary and the last ledger are still refused, silently — the ✕ is not drawn
  for the primary at all.
  **Every currency has a flag, including the five no country owns.** XAF 🇨🇲,
  XOF 🇨🇮, XPF 🇵🇫, XCD 🇦🇬 and XDR 🇺🇳 borrow the union's seat or largest
  member in `scripts/gen-currencies.mjs`'s `FLAGS`; a globe or a bank glyph read
  as "this currency has no flag" rather than "no single country", which is what
  it was reported as.
  **The add-currency page is a search box and a list, and nothing else.** The
  paragraph explaining decimals was removed — it described three currencies the
  user could see for themselves — and the search bar sits `20` below the app bar
  (`searchWrap.paddingTop`) rather than `8`. The count line ("166 of 166
  currencies") stays: it is a label, not a paragraph.
  **The Categories page is a heading and a list.** The opening paragraph, the
  note at its foot and the deleted section's paragraph are gone, and the
  category editor carries no subtitle for a main category (only "A subcategory
  under X" when one is being made), because the page had already explained what
  categories are and the sheet repeated it.
  **A bordered list of rows holds the inset itself.** `CategoryEditor`'s
  Subcategories box is a `borderWidth: 1` frame around `Row`s, and `Row` has no
  horizontal padding — the screen's inset normally gives it air — so the avatars
  sat against the border. The box carries `paddingHorizontal: 12`; the rows'
  dividers are inset with it, which reads as deliberate.
  **A chip's label is `Satoshi_400Regular`.** Bold made a row of three read as
  three headings, so `chipText` in `ui/components.tsx` is the light face, and
  every chip in the app — range rows, kind rows, settings choices — follows it. Three chips and one
  switch did not earn a navigation each way, and `ThemeScreen.tsx` /
  `ShortNumbersScreen.tsx` were deleted with their routes, their `PUSHED_TITLES`
  entries and the `theme.title` / `short.*` strings. Do not reintroduce a page for
  either; `AccordionRow` is the shape for any future setting that is one tap's
  worth of choice.
- **The order of the sections is the owner's, and it is a reading order, not a
  priority list:** Preference, Privacy, Currencies, Categories, Account,
  Security, Rate, Conversion, Live prices, Diagnostics, This build. The build
  section is last on purpose — it is the technical footnote of the page. **Account has its own
  section and card** on the index, not a row inside PREFERENCES, and the page is
  one: the Google sign-in and Drive backup, then Data (import, export, sync) and
  Start over (clear, reset) beneath it. There is no separate Data page, no "Your
  details" section and no name field — the owner asked for each of those to go.
  `issuerName` still exists in the store and is still read by the invoice PDF, so
  a backup that carries one prints it; nothing in the UI writes it. The
  owner's words for the notifications row are the description: "Configure
  notifications you want to receive". The three shared shapes a settings page is
  made of — `ToggleRow`, `ReadOnlyRow`, `DangerRow` — live in
  `ui/settingsRows.tsx` with `SettingsPage`, so two pages cannot drift into two
  versions of a confirm row. **`SettingsPage` carries the top gap** (`paddingTop:
  metric.pad`) because a page that opens with a `Card` has nothing above it —
  `SectionHead` brings its own margin and a bare card does not, which is the
  same trap as a screen starting with a card. Put it there, not on each page.
- **Notifications are one switch, not four.** `notifyBudget`, `notifyPlanned` and
  `notifyGoals` still decide what is due (`noticesFor`), but Settings shows a
  single **Notifications** toggle that sets all three together, and the lead time
  is fixed (`notifyLead`, '1 day before') with no picker. The owner's rule: the
  app knows what is worth a notice, so it says what it will tell you about and
  asks nothing else.
- **The Invest tab is one card, and it is deliberately bare.** The portfolio
  value, today's move, the Performance↔Allocation toggle, the curve and the range
  chips share one surface. There is no legend, no second gain figure, no
  freshness note and no divider: the owner removed each of them, and the chart
  plots the **value line alone** — the grey cost rule read as a stray mark on the
  short windows, where the two series sit on top of each other. `DELAY_NOTE`
  ("free feeds are delayed") therefore appears in Settings, not here; do not
  reintroduce a "live" claim on this card to fill the space.

  **The shape is the owner's, copied from a trading app.** `ACCOUNT VALUE` and its figure,
  then two figures — `LAST 24H` (the feed's own day change) and `RATE OF RETURN`
  (gain over the cost basis) — each with a `↗`/`↘` arrow, then the view toggle,
  then the curve, then the range row along the card's foot. **Two figures, and
  they are the totals**: `TOTAL GAIN` (value − cost) and `RATE OF RETURN` (that
  gain over the cost basis). The chips change the *chart*, not the headline — the
  owner had the window pair (`1W` / `1W %`) removed twice before it stuck, because
  a headline whose meaning changes as you browse the curve cannot be compared
  with the number you read a moment ago. **There is no custom period on this
  card**: the gear and its sheet are gone, so the seven chips are the only
  windows it offers. The range row is `1D 1W 1M 3M YTD 1Y MAX` plus the custom
  gear, spread edge to edge, and only the chosen window is filled (`surface3`).
  `YTD` is a calendar window (1 January), not a day count. The curve is **one
  colour** (`Sparkline`'s `color`, the accent): a price series has one colour and
  the direction is the shape, so the green/red run split belongs to cash flow, not
  here. The label reads `ACCOUNT VALUE` because the owner asked for the picture's
  wording verbatim; the app's own vocabulary would call it the portfolio. Do not
  reintroduce the legend, the second gain line, the freshness note or the grey
  cost rule.
- **An OTA update is something the user can ask for.** Settings › THIS BUILD ›
  *Check for updates* (`ui/updates.native.ts`) checks, downloads and restarts.
  The default policy applies an update on the *next* launch, which is invisible —
  `eas update --branch preview` publishes one, and the runtime version
  (`appVersion`) must match the installed APK or it will not be offered.
- **Publishing from this workspace: stop the preview first.** `eas update`
  exports into `app/dist/` and clears it first, while `npm run preview`'s watcher
  writes the same directory — the publish then dies with `ENOTEMPTY: directory
  not empty, rmdir '.../dist'`. Stop the watcher (`pkill -f scripts/preview.mjs`),
  publish, then relaunch `setsid npm run preview`. `eas update` also needs
  `--environment preview` whenever it runs `--non-interactive`.
- **`Opening` draws no text.** The keystore beat before the store may read is a
  plain themed page; a sentence shown for two frames on a first launch reads as
  the app doing something slow when it is doing nothing. Only a *failure* speaks.
- `src/ui/notify.ts` — the browser side: permission, `showNotice`, and `deliver`,
  which shows the due-and-unseen notices and remembers the keys it showed in the
  `KeyValueStore`. Web-only like `download.ts`; a no-op off the web. Only notices
  actually shown are recorded, so a refused permission leaves them pending.
- `src/logic/flip.ts` — the face-down rule behind "Flip to hide": `isFaceDown`
  (one reading, in g) and `faceDownSustained` (three in a row). Pure; the sensor
  is `ui/flip.ts` / `ui/flip.native.ts`, resolved by Metro like the storage seam.
- `src/ui/FlipSheet.tsx` / `src/ui/NoticeSheet.tsx` — the two sheets the app
  raises over everything: what a flip did and how to show the figures again, and
  the reminders `logic/notify.ts` says are due.
- `src/logic/text.ts` — pure string rules (first-letter `capitalise`). Kept out
  of `ui/` so it can be unit-tested.
- `src/logic/keyboard.ts` — how much of the screen the keyboard covers
  (`keyboardOverlap`) and how far a scroller must move to clear it
  (`scrollDelta`). Pure; only the web path needs the first, because a soft
  keyboard shrinks `visualViewport` but not `innerHeight`.
- `src/ui/keyboard.ts` — the web seam over it: `useKeyboardOverlap` (what `Sheet`
  adds to its bottom pad) and `useRevealFocusedField` (installed once in
  `App.tsx`). Both no-ops off the web.
- `src/data/currencyMeta.ts` — **GENERATED.** All 166 currencies. Do not
  hand-edit; run `node scripts/gen-currencies.mjs`.
- `src/data/categorySuggestions.ts` — the category catalogue, one list with two
  jobs: `coreCategories()` are seeded on a first run, `remainingSuggestions()`
  are offered in Settings → Categories.
- `src/data/walletTemplates.ts` — one-tap wallet presets for the Add-wallet
  form; `remainingTemplates()` hides names the user already has.
- `src/state/AppState.tsx` — the one store, shared by context.
- `src/state/nav.tsx` — tab + pushed-route navigation.
- `src/ui/theme.ts` — design tokens (light/dark/system). Colours are copied from
  the original prototype; **spacing is not.** The prototype's 16px insets and 12px
  gaps read as cramped on a phone, so `metric.pad` (18) and the card/hero gaps are
  lifted a notch on the product owner's request. The token is the single source:
  a card's padding, the app bar, the sheet and a screen's side margin all read
  `metric.pad`, so every left edge in the app lines up — do not reintroduce a
  literal `16` for a horizontal inset.
- `src/ui/shell.tsx` — status bar, app bar, tab bar, and `Screen` (bar + body).
- `src/ui/Text.tsx` — **the only place `Text`/`TextInput` may be imported from.**
- `src/ui/motion.tsx` — reduced-motion-aware transitions (`ScreenFade`, `useEasedFraction`).
- `src/ui/RateNote.tsx` — the rate line under converted totals.
- `src/ui/charts.tsx` — donut, sparkline, trend, drawn with react-native-svg.

## Money and storage rules

- **Money is never a float.** Amounts are integers in minor units.
  `toMinor`/`fromMinor` in `money.ts` are the only conversion. Nothing outside
  `store.ts` sees a minor unit; nothing inside it sees a decimal. This is what
  stops a balance built from stored decimals drifting (ten stored 0.10s sum to
  0.9999999999999999).
- **The stored shape is flat** (`balanceMinor`, `amountMinor`, `avgMinor`), not
  the domain shape. `toStored`/`fromStored` convert. A transaction's currency is
  looked up from its account, never repeated, so the two cannot disagree.
- **Everything read is validated.** A bad row is dropped, not trusted; a blob with
  no wallets, a wrong `version`, or unparseable JSON falls back to the seed. Losing
  edits beats a broken screen.
- **The seed is written back on first run**, so the next load is a real read and
  `seeded` (from `loadData`) distinguishes a fresh install from real data.
- `withContext(loaded, displayCurrency, rates, today)` attaches live rates and the
  current day — rates are not stored, because a stored rate is a stale rate.
- **One key for the dataset:** `allfold.data.v1`. Preferences use their own
  `allfold.*` keys via the `KeyValueStore` seam. `allfold.display` is legacy and no
  longer read.
- When this grows past a few thousand rows, the swap is SQLite behind the same
  `KeyValueStore` shape — `store.ts` is the only file that changes.

### Transfer destinations

- **A transfer's destination is decided by currency first.** `transferDestination`
  in `finance.ts` is the one place that says where money can land: only wallets in
  the chosen currency, only their accounts in that currency. Both transfer editors
  read it rather than re-filtering, so the rule cannot drift between them.
- **A currency with no wallet is a real destination, not an error.** The flow
  offers to create the wallet (`new::{CUR}`) and then the account
  (`new:{walletId}:{CUR}`). It must never fall back to a wallet of another
  currency — that is how an AED account was once created inside the GBP wallet.
- **The default destination stays same-currency**, so the ordinary transfer opens
  ready to save and a cross-currency one is a deliberate choice.
- **The seed hides three bugs, so there is a second one.** `stressDemo()` renames
  the investment wallet to a generated id, adds a second EUR wallet, and adds a
  second EUR account. Test rules about investment-wallet identity, per-currency
  wallet grouping, and transfer destinations against `stressDemo()`, not
  `demoData()` — the seeded ids make an id-prefix test pass by luck.
- **The demo holdings are not all GBP, and not all stocks.** `demoData()` puts an
  S&P 500 ETF in EUR, a fund in USD and a coin in GBP beside the four stocks, so
  the stock-only pie, the multi-currency conversion and the wallet's all-kinds
  donut are all exercised by the seed rather than only by a test fixture. Demo
  holdings equal the sum of demo trades — add a trade with a holding, not just a
  holding, or the position and its history disagree.
- **The demo exercises the income features, over about two years.** The
  investment history starts ~2 years before `DEMO_TODAY` (not one quarter), so the
  multi-year and "last year" windows have something to show. HSBC-G and CSH2 carry
  a **`rateChanges` history** (a forward-only rate move), `autoPost: 'monthly'`,
  and a `rateStart` two years back. Their posted interest is **generated in
  `demo.ts` by the same arithmetic the app posts with** (`planForHolding` +
  `postingsDue` + `interestForPeriod`), never typed by hand — a hand-written
  figure would drift from the calculation. Because every due date is already
  posted, the app's own poster finds nothing to add on load, so the seed stays
  untouched (the "Sample data" banner keeps showing and opening the app is not a
  write). The posted money is **credited to the investment account's balance** in
  `ACCOUNTS` (built after the postings), or the demo's own figures would not add
  up. Changing a rate, a `rateStart`, a trade date or an `autoPost` in the demo
  therefore changes the seed's balances — rebuild and re-check the finance tests.
- **Two ways to start over, and they are not the same thing.** `startEmpty`
  (AppState) replaces the ledger with an empty one and keeps the currency
  preferences — the "Start fresh" button on the Wallets sample banner, and the
  **Clear all data** row in Settings → DATA. `resetData` throws the ledger away
  and reseeds the sample — the **Reset to demo data** row beside it. The two rows
  sit together and say plainly which is which, because "reset" alone reads as
  either one. Neither is undoable, so each asks first (a confirm row, not a nested
  modal), and Clear all data is the one a real user reaches for once they have
  their own data in: it must leave a valid, empty, *seeded=false* ledger, never a
  bare `null` that would reseed on the next load. It also **trims the ledgers to
  the primary**: `activeCurrencies` is a preference, not part of the dataset, so
  a wipe that only rewrote the dataset left the four currencies the sample
  opened with on the Wallets tab — which reads as "the clear did not work". The
  primary survives because something has to price and lead everything; the rest
  go with the records. **The row no longer says so**: the owner had every
  sub-text removed from Settings › Account (the Import, Export, Clear all data,
  Reset to demo data rows and the Automatic backup block), so the trim is a
  behaviour the screen does not announce. Keep the behaviour; do not re-add the
  sentence without asking.

## Editing rules (Phase 3)

Mutations are pure and live in `logic/mutate.ts`. Every function takes the domain
data and returns new data plus a `Result` (`{ ok }` or `{ ok: false, error }`).
They do no I/O and read no React state, so they are tested directly in
`tests/mutate.test.mjs` without a renderer or a store.

- **`AppState` owns one `apply` helper.** It runs a mutation, and on success
  writes the result through `saveData` and updates state. Every editor goes
  through this, so no screen can save without persisting.
- **An account `balance` is a stored running total, not derived from its
  transactions.** So editing or deleting a transaction must **reverse the old
  amount and then apply the new one** — `editTransaction` applies `new − old`.
  Skipping the reversal, or recomputing the balance from transactions, silently
  drifts it away from the stored figure the user sees.
- **A budget `spent` is its own figure, not `spendByCat`.** The stored value and
  the computed spend do not agree (the seed's `spent` is a snapshot). Do not "fix"
  a budget by recomputing `spent` from transactions.
- **Editors are modal sheets over the screen that opened them**, and navigation is
  a real back-stack. An editor is reachable from more than one screen (a holding
  from Invest *and* from an account), so it must not assume where it came from.
- **The add sheet is a modal on the same back-stack, not a `Root` flag.** It rides
  the stack as a route (`{ name: 'add', id }`) exactly like an editor, so a screen
  pushed from inside it — the category manager, via the gear on the Category field
  — lands on top and Back returns to the sheet, not to the tab behind it. When the
  sheet was a boolean in `Root`, the gear had to *close* the sheet to make room for
  the manager, so Back dropped the user onto the tab with their half-filled form
  gone. Keep the sheet on the stack; do not reintroduce an `adding` flag. The
  route `id` carries the sheet's mode (`''` for the transaction form, `instrument`
  for the picker), so a screen pushed *over* it and popped back reopens the sheet
  on the form the user left it on — the sheet unmounts while the pushed screen is
  on top, so local mode state would reset to the transaction form.
- **A prerequisite editor opened from the sheet leaves the sheet on the stack.**
  The sheet's Investment picker hands off to the holding editor, which needs an
  investment account (and an account needs a wallet). `pickInstrument` and
  `addOffMarket` in `AddSheet.tsx` close the sheet (`onClose`) **only when they
  are actually handing off** to `editHolding`; when a prerequisite is missing they
  push the prerequisite editor and leave the sheet in place, so saving or
  cancelling the account returns to the sheet the user was working in. Closing the
  sheet first (which the flow used to do, before pushing the prerequisite) popped
  it before the prerequisite existed, so creating the account stranded the user on
  the tab behind it with the investment they had just picked gone. The Invest
  tab's own empty-state CTA (`InvestScreen.tsx`) has no sheet to preserve and
  pushes the same prerequisite editors directly.
- **A new wallet with no accounts still shows**, labelled "No accounts yet" —
  filtering empty wallets out made a freshly created wallet vanish.
- **Holdings show for an Investment account even when it is empty**, otherwise
  there is no entry point to add the first holding.
- **A transaction is locked to its account's currency.** It stores no currency of
  its own. So the account picker offers only accounts in the currency in play, and
  `editTransaction` refuses a move to another currency outright rather than
  reinterpret the amount. Enforced in the mutation, not only the picker.
- **A currency ledger is a place you can act, not just read.** `CurrencyScreen`
  carries "+ Add" on both the accounts and the transactions section, and its rows
  open the editor. The currency travels as a third part of the `new:` id
  (`new::NGN` = new, no parent, in NGN), which is how a pushed editor learns its
  ledger.
- **Top-level screens that start with a `Card` need their own top padding.**
  `SectionHead` and `Hero` bring a top margin; a bare `Card` does not, so a screen
  beginning with one sat flush against the app bar. Three did at once — account,
  currency ledger and holding — and were fixed the same way: `paddingTop: 16` on
  the scroll content (`s.content`), which is what Backup, Import and Categories
  already used. Check the first child when adding a screen;
  `tests/screenTopGap.test.mjs` reads every `contentContainerStyle` in
  `src/screens/` and fails, naming the file, if the first child is a `Card` and
  the content has no `paddingTop`.
- **Deleting a category keeps its transactions, and now keeps the label too.**
  A category is a label, not the money, so `deleteCategory` never touches a
  transaction. A category nothing refers to is removed; one that transactions (or
  a planned payment) still name is kept as a **tombstone** — `deleted: true`,
  hidden from every picker (`flattenCategories` skips it, subtree and all) and
  shown greyed with a "Deleted" tag, so the row still reads what it was. It is
  restored with `restoreCategory` (clears the flag; nothing re-points), or removed
  for good with `purgeCategory`, which is the *only* path that re-points — to the
  parent when there is one, else the first surviving *live* category. The only
  refusal left is a purge with nothing live to re-point to. If you change this,
  keep the tombstone and the re-point inside the mutation layer: a screen that
  "cleans up" first is not a guard.
  **A delete takes the subtree, and the sheet asks first.** `deleteCategory`
  walks `descendantIds` and treats every category in it the same way (tombstone
  when named, drop when not), and drops any budget that pointed at one of them.
  It used to refuse when a subcategory was attached ("Delete or move it first"),
  which made the user delete the children one at a time to reach the parent; the
  confirm is now where the warning lives: `DeleteButton` takes an `ask` line
  ("Delete {name} and everything under it?") and, when it has one, the way out
  is **No** rather than Cancel — the same shape as deleting a currency. A
  subcategory row on the sheet carries no subtitle; "Tap to edit or delete" was
  a sentence telling the user what the chevron already said.
- **Pull-to-refresh re-pulls rates and quotes, and lives on every scrollable
  screen but Settings.** Dragging down from the very top calls `refreshAll()`
  (AppState), which re-runs the rate and quote fetches and resolves when both
  settle. Use the `PullToRefresh` wrapper (`ui/PullToRefresh.tsx`) in place of a
  bare `ScrollView`; it uses the platform `RefreshControl` on native and its own
  DOM touch listeners on web, because react-native-web's `RefreshControl` is a
  no-op and its `ScrollView` overrides the touch props. Settings is excluded: it
  is a page of switches with nothing to re-fetch.
- **A wallet can be pinned to one currency** (`Wallet.currency`). A pinned wallet
  holds only that currency, so its total is an exact sum rather than a converted
  estimate. Enforced in the mutations: `addAccount`/`updateAccount` refuse an
  off-currency account, and `updateWallet` refuses a pin while the wallet already
  holds another currency. The account editor follows the wallet into its pin so the
  common path never hits the refusal. **An investment wallet is the one carve-out**
  (`currencyMismatch` returns null for it): it may hold accounts in several
  currencies, each shown in its own, because an instrument need not be priced in
  the wallet's reporting currency. There the hero still leads with the wallet's
  value — the same `walletValue` figure the Wallets tab shows for it, so the row
  and the screen cannot disagree — marked `≈` because it is a conversion, and
  lists the exact per-currency lines beneath it. It must **not** lead with the
  first per-currency line: the big number then reads as "the value" while the
  wallet's real total sits in a small line below, which is what made the hero
  look wrong.
- **A transfer moves both legs at once.** `addTransfer`/`editTransfer`/
  `deleteTransfer` adjust both balances together, each in its own currency. A
  cross-currency transfer stores `fromAmount` and `toAmount` separately and records
  the achieved `rate` — the app never re-derives the arriving amount from the
  market rate, because what the bank delivered is the fact. `deleteAccount` removes
  any transfer with a leg in the account; half a transfer would move one balance
  without the other. `FinanceData.transfers` is optional so fixtures and blobs
  written before transfers still work.
- **Transfer is a chip beside Expense/Income, not a third top tab.** The `+`
  sheet's top row is two tabs (Transaction / Investment); the kind chips below are
  Expense / Income / Transfer. Leaving transfer mode via the Transaction tab resets
  the kind to Expense (`showTransaction`), so the two rows never disagree.
- **Both transfer forms offer a wallet→account cascade.** `TransferForm`
  (`AddSheet.tsx`) and `TransferEditor` (`Editors.tsx`) ask for the destination
  wallet first, then list only the accounts inside it, excluding the source.
  Picking a wallet follows it to its first usable account. An account name alone is
  ambiguous once several wallets hold accounts.
- **An invoice is a debt, not a movement.** It is the mirror of a planned payment
  coming in — a person, a positive amount, a due date, its own currency — but it
  never touches an account balance: the money has not moved, and inventing a
  transaction would double-count when the real one is entered. Settlement is a
  single field, `paid`: absent means still owed, a `YYYY-MM-DD` means the day it
  came in. `settleInvoice(d, id)` clears it and `settleInvoice(d, id, date)` sets
  it, so marking and unmarking are one mutation and unmarking never invents a
  date. `editInvoice` leaves `paid` alone — correcting an amount must not
  un-settle. An invoice amount is refused if zero or negative (a bill you owe is a
  planned payment). `FinanceData.invoices` is optional so blobs written before it
  existed still load; `invoicesOf()` reads through the optional. Invoices are shown
  on the **Budgets** tab, beside planned payments, with a per-currency "owed"
  total (never one converted figure) and overdue debts flagged — on by default, not
  behind a setting. The demo ships one invoice with the full "more details" block
  (so a fresh install shows a fuller invoice as well as simple ones) and the rest
  as name, amount and date.
- **The FAB sheet has three chips, and Invoice is one of them.** The centre button
  opens a sheet whose top row is **Transaction · Investment · Invoice**, and all
  three are modes of the *same* sheet — the chips stay on screen and the user
  switches between them without losing their place. Invoice is a peer of the other
  two because that is where a user looks for "record something new", even though a
  debt is not a movement. The form is one component, `InvoiceForm`
  (`screens/InvoiceEditor.tsx`), with no sheet around it; the add sheet renders it
  bare, and `InvoiceEditor` wraps the same form in the standard `Sheet` for the
  Budgets screen's own "Add" and the rows that open an invoice. One form, two
  doors — do not fork a second invoice form into the sheet. (Before this, the
  Invoice chip closed the sheet and handed off to a separate screen; do not restore
  that — it left the user with no way back to Transaction or Investment.)
- **An invoice can be saved as a PDF to send on.** `logic/invoicePdf.ts` writes a
  one-page A4 document by hand — no library and no server, the same ethos as
  `xlsx.ts` and the import samples, so it works offline. It is pure and DOM-free:
  it returns `Uint8Array` bytes, and the screen hands them to `saveFile`. Text is
  drawn in a base-14 Helvetica with WinAnsi encoding, so a currency symbol that is
  not in WinAnsi (₦, ₹, ₾ …) falls back to the ISO code rather than being dropped
  or mangled. The document carries the issuer's name when they have given one
  (Settings › Your name), the payee, the amount in the invoice's own currency, the
  due date, whether it is settled, and the note. When the user has added any of
  the optional "more details" (below), those are printed too, in two columns under
  the note, in the same groups and order the editor shows them. The footer carries
  the Allfold mark — the logo's folded-note ribbon, redrawn as filled vector
  facets rather than an embedded bitmap, so the file stays image-free and the mark
  stays crisp at any size — beside the line "Created with Allfold". The invoice is
  a *record*, so the PDF never invents a business identity, tax or sequential
  numbering the app does not have.
- **An invoice can carry optional "more details".** A simple invoice is a name, an
  amount and a due date, and stays exactly that: the extra fields sit behind a
  "More details" control the user opens, and a simple invoice stores and exports
  byte-for-byte what it always did. The fields are grouped the way an invoice form
  usually is — *Your business*, *Customer*, *Invoice details*, *Payment* — and the
  one spec that names them, `logic/invoiceDetails.ts` (`INVOICE_DETAIL_GROUPS`),
  is read by the editor, the store and the PDF, so what is shown, stored and
  printed cannot drift. Every field is optional and stored as a trimmed string;
  a blank one is dropped, so "no details" is one shape (`undefined`) and an
  invoice with none stores no `details` key. `cleanInvoiceDetails` is the single
  cleaner, used by the store on save, by the editor before it builds a PDF draft,
  and by the mutation that records the invoice. These are *printed strings*, not a
  VAT line: no rate is applied and the "owed" totals are untouched.
- **An invoice can be saved as a CSV.** `logic/invoiceCsv.ts`
  writes the table; `logic/csv.ts` is the writer underneath it (`csvCell` quotes a
  field only when it must — delimiter, quote or newline — and doubles the quotes
  inside, RFC 4180, the exact inverse of `parseCsv` in `import.ts`). The downloaded
  file is UTF-8 with CRLF rows and **no byte-order mark** — a BOM shows as a stray
  "ï»¿" before the first heading (`payee`) in viewers that do not strip it, and the
  machine-readable columns (a bare amount, a currency code, ISO dates) are ASCII, so
  a spreadsheet reads the file right without one; the app's own sample CSVs carry
  none either. `csvText` is the bare table (LF, no BOM, so it
  round-trips through `parseCsv`) and `csvBytes` is what the screen downloads —
  `csvText` plus CRLF rows, and plus the formula guard: a cell beginning `=`, `+`,
  `-`, `@`, a tab or a line break is prefixed with an apostrophe, the spreadsheet's
  own "this is text" marker, so a payee named `=HYPERLINK(...)` cannot execute when
  the file is opened. The control characters are covered because a formula can hide
  behind one — OWASP lists tab, CR and LF together, and the download's own
  `\n` -> `\r\n` rewrite turns a leading `\n` into a leading `\r`, so both belong in
  the guard. Only the *first* character matters: a note that merely contains a
  newline keeps its text. The guard lives in `csvBytes` alone because that is the
  only path a spreadsheet opens; `csvText` stays exact for the round trip, and
  numbers are untouched so a negative `amount` remains a value. The
  columns are `payee, amount, currency, due, paid, status, note`, then one column
  per optional detail field (in the editor's order, empty when the invoice does not
  carry it). The amount is written
  as a plain number and the currency is its own column — never a formatted `£1.50`,
  which a spreadsheet would read as text and refuse to sum. `status` is
  "Outstanding" or "Paid" beside the raw `paid` date, so the file is readable as
  well as machine-sortable. The editor exports the invoice on screen. The CSV is a
  *data* file, the PDF a *document*; they are separate exports for separate jobs.

- **A shared goal is joined by a link, and the link carries the goal.**
  `logic/invite.ts` makes a short code (`JP27-ADA2` — the alphabet drops 0/O, 1/I/L
  and 5/S so it can be read out loud) and a payload holding the name, target,
  currency, due date and who sent it. The link is
  `https://host/#/join/CODE?d=<payload>`: a **fragment**, because a static host
  serves it with no rewrite rule and the payload never reaches a server's logs.
  There is no server lookup, so an invite opens on a phone with no signal and
  shows what it is before anything is created.

  The code lives on the goal (`GoalShared.invite`), made by `shareGoal` and
  repaired by `ensureGoalInvite` (idempotent, called once from the goal screen),
  and **carried through every edit** — `sharedFields` treats a code as enough to
  make a goal shared, because a goal can be shared before anyone has joined and
  the old code dropped `shared` entirely when `people` was empty, which killed
  the link on the next edit. `joinGoal` creates the goal from the link's own
  fields and puts the sender on it as the one other person; joining the same code
  twice is refused by name.

  The card shows the **short** link (`inviteShortLink`) and copies/sends the full
  one: a percent-encoded JSON blob is unreadable on a card, and the short form is
  a label, not a working link. `readInviteLink` refuses a code with no payload
  rather than half-accepting it — a screen that shows an invitation it cannot
  describe is worse than one that says the link is broken. What the link does
  *not* do is move money between two phones: each side keeps its own record until
  sync is deployed, and the copy says so — and the **sender is never told** the
  other person joined, because nothing carries that back.

  Where the link points is `inviteBase()`, in that order: `EXPO_PUBLIC_APP_URL`
  (what `npm run update` bakes in — the preview channel's own host, so a link
  sent from the phone opens the web app today), the page's own origin on the web
  (a link naming a domain the app is not served from opens nothing, which is the
  difference between an invite that works and one that looks like it does), then
  `DEFAULT_APP_URL` for a device build with no env. **Universal links are not
  set up**: on a phone the link opens a browser, not the app, and the app has no
  `Linking` listener — the path that works on a device is copy → Budgets → "Join
  a goal with a link" → paste. Making the tap open the app needs a live domain,
  `assetlinks.json` / AASA and `intentFilters`, which is the next step, not a
  code change here.

  Two traps found by testing it as two people rather than one:
  - **A hash-only navigation is not a page load.** A link pasted into the address
    bar of an app already on screen changes the fragment and nothing remounts, so
    the mount-time read never fires and the invite did nothing at all. `Root`
    listens for `hashchange` as well.
  - **The demo must not ship a fixed invite code.** Every install seeds the same
    demo, so a fixed code is the *same* code on both phones and the second
    person's join was refused as "already on this goal" — the feature looking
    broken only when two people use it. The goal screen mints a code per install.
  Joining **lands on the joined goal** (`nav.replace`), not on whatever was behind
  the invitation: opened from a link, that was the Wallets tab, so the one thing
  the person came for was the one thing they did not see.

## The app is the design of record

`app/` is the source of truth for how the product looks and behaves. It began as
a port of the Phase 0 clickable prototype (since removed — the app superseded it),
and a handful of the prototype's decisions were bugs that the port deliberately
did **not** copy. These stay written down because the *reasons* still bind, and
because a future change could reintroduce one by accident:

- **`SYMBOL_AFTER = ['NGN','JPY']`.** Wrong. ICU puts the symbol first for all 166
  currencies in en-GB; the prototype's "1,850,000.00 ₦" is not how naira is
  written. `gen-currencies.mjs` derives placement from ICU. There is a regression
  test. **Anything that re-adds a hard-coded symbol-after list is a regression.**
- **The centre add button.** The prototype positioned it absolutely on the centre
  line, raised so it straddles the bar inside a painted notch, with gutters on the
  two adjacent tabs. The app **does not** copy this — see the floating-button trap
  below. Do not reintroduce the notch or the gutters.
- **Spacing is loosened, not copied.** The prototype's 16px insets and 12px gaps
  are tight on a phone; the app uses `metric.pad` (18) and slightly larger
  card/row/hero gaps. This is deliberate. Colours are still the prototype's
  verbatim — only the air differs.

## Visual language

- **Labels are sentence case, applied at the display layer.** `sentenceCase`
  (`logic/text.ts`) turns a shouted label into a sentence as it is drawn, so the
  i18n copy stays as written, all nine locales get it at once, and an acronym or a
  currency code survives (`PIN`, `ETF`, `GBP`, `1D`). `SectionHead`, `HeroLabel`,
  `HeroRow`, `Pill` and `Tag` apply it; a mixed-case string passes through
  untouched, so a real sentence is never re-cased. Uppercase tracked labels were
  the strongest generated-template tell in the 2026-11-29 design audit — do not
  reintroduce `textTransform: 'uppercase'` or a `letterSpacing` that exists only to
  air out capitals.
- **A section head is `type.heading` (17), not 14.** In sentence case, 14 bold
  reads as a caption; 17 gives a screen three real levels — heading, body,
  caption.
- **The hero is a card, not a full-bleed band.** It carries `metric.radius`, a
  22px padding and a 16px margin above and below, so it sits on the `metric.pad`
  grid like every other surface. A full-bleed version (no radius, flush under the
  app bar, `marginHorizontal: -metric.pad`) was tried on 2026-12-07 and the
  product owner rejected it — do not reintroduce a negative horizontal margin on
  `s.hero`. It is still the one loud surface, by colour and size; the bleed was
  not what made it loud.
- **Content bottom padding must clear the floating button, not the tab bar.** The
  `+` is 64px tall sitting 12px above the bar, so its top edge is 150px from the
  bottom; `paddingBottom` is 160. At 96 the last row of any list could never be
  scrolled clear of it and its toggle and chevron stayed covered. A target sweep
  cannot catch this — a covered control is still 44pt tall.
- **The type ramp is closed.** Every text size is a `type.*` token — `tiny` 12,
  `label` 13, `small` 14, `body` 15, `heading` 17, `title` 22, `big` 30,
  `hero` 34. `big` exists for a *pushed* screen's lead figure (an account's
  balance, a holding's value), a step below the tab hero so the two tabs keep the
  loudest number in the app. A literal `fontSize: 16` is a size nobody can name;
  if a figure needs a size the ramp lacks, add the token, do not type the number.
  Glyph sizes are the one exception and stay literal — a chevron, an emoji and a
  flag are ink, not text, and they scale with their own box.
- **A small text control's hit area comes from padding, not `hitSlop`.**
  `hitSlop` is a no-op in the web build, so a 17px "Edit" link measured 23x45
  until `sheadAction` grew `paddingHorizontal: 11` with a matching
  `marginHorizontal: -11` — 45x45, and the heading's height unchanged. It also
  needs `accessibilityRole="button"`: without a role a screen reader reads a run
  of text.
- **An empty state is `Empty`, with the action that fixes it.** One component
  (title, hint, optional action) rather than a bare sentence in a card: an empty
  list that only says "nothing here" is a dead end for a first-run user. Pass the
  action whenever the screen has one.

## Traps

These have all bitten. Each cost real debugging time.

### Money and rates

- **Rate direction.** The feed quotes *units per USD*; the app stores *GBP per
  unit*. A currency's GBP value is the USD→GBP leg divided by its own USD leg,
  computed once on ingest. Getting the leg the wrong way round gives a
  plausible-looking wrong number (~£1,278 instead of ~£718 for $950), so it is
  tested explicitly.
- **An amount field shows the money and keeps the value canonical.** Typing
  `2000` shows `2,000.00` — thousands grouped, with the currency's own decimals —
  while the editor's state stays `2000`, because `Number('2,000.00')` is `NaN` and
  every editor parses what the field hands it. `logic/amountInput.ts` is the whole
  rule (`amountDisplay`, `amountEdit`, `amountEditing`), `TextField`'s `money` prop
  wires it, and `tests/amountInput.test.mjs` types each keystroke the way a phone
  does. Three ways it goes wrong if the caret is left to the platform, all found in
  a browser rather than by reading the code:
  - **The caret must be placed.** The field always shows `.00`, so unless the
    caret is put back at the end of the digits actually typed, the next digit lands
    *after* the decimals (`5.00` + `0` → `5.000`, capped away to nothing).
  - **The edit must be diffed against the text on screen.** While the decimals are
    being edited the field shows them unpadded (`2,000.5`); diffing the keystroke
    against the *padded* form read it as "no change", and the typed digit vanished.
  - **The decimals must not be re-padded while they are being edited**, or a
    deletion looks like nothing happened — `2,000.50` minus a digit is `2,000.5`,
    which pads straight back to `2,000.50`.
  A money field is an **amount in a currency**, not every decimal input: a share
  price can carry more decimals than the currency has (a penny stock at 0.0012), a
  quantity is not money, and a rate is a percentage. Those keep `keyboardType` and
  no `money` prop. The suite also fails, naming the file, if a `TextField` with
  `placeholder="0.00"` is added without a `money` prop.
- **Decimals are per currency.** 32 currencies use none (JPY, KRW, VND). `fmt`
  reads the count from ICU data; a fixed 2 renders "¥52,000.00", which is wrong.
- **An explicit `.ts` in an import defeats the platform split.** Metro resolves
  `./random` to `random.native.ts` on a device, but `./random.ts` pins it to the
  web file — so the `.native.ts` written for Hermes **never ran**, and a phone
  said "This device cannot make secure random numbers, so your data cannot be
  encrypted" while the pure-JS AES-GCM fallback that needed those bytes sat
  there working. The tests import `src/logic/*.ts` by extension (Node needs it),
  so a module a test touches **cannot** be split: install the platform
  difference at the entry point instead (`src/polyfills.native.ts`, imported
  first from `index.js`), which no import path can bypass. `random.native.ts`
  is deleted; `tests/cryptoPolyfill.test.mjs` pins the wiring and the order.
  Check a split actually loads before believing in it — the web preview cannot
  show a `.native.ts` file that is never resolved.
- **Hermes lacks `Intl.DisplayNames`.** Never resolve currency names at runtime on
  device. The generated table exists for this reason.
- **Symbol spacing.** Glyph symbols sit tight ("$950.00"); letter-like symbols need
  a space ("KWD 52,000.500"). `symbolSeparator` decides; do not pad-and-trim.
- **`conv()` short-circuits when source and target are equal.** The multiply/divide
  round trip is not exact (`1 / 0.74 * 0.74 !== 1`), so the identity case has to be
  exact or converted totals drift in the last digits.
- **A rate that fails to refresh keeps its old timestamp** and is labelled stale.
  Do not present a stale rate as live.
- **There are two rate numbers, and they answer two questions.** `RATES_TTL_MS`
  (5 min) is the **poll interval** — how often the app asks. `RATES_WARN_MS`
  (90 min) is the **amber threshold** — when an age is worth flagging. They were
  one value while the feed published hourly; with an intraday feed they diverge,
  and conflating them paints the rate line amber every weekend. The reason is in
  the feed's shape: the reference half of the table is republished hourly and FX
  is shut at the weekend, so the newest print there is can legitimately be 59
  minutes old. Warning at that point is a false alarm about a market that has
  simply closed. Both are pinned by regression tests.
- **A stale tick must never override a fresher value.** Yahoo keeps answering
  with its last tick when the market is shut. Measured on a Sunday: the reference
  feed had republished at 20:00 while Yahoo's newest tick was 23:58 on Friday, so
  laying the intraday figures over the reference replaced fresh values with
  two-day-old ones **and** stamped the table two days old. `mergeIntraday`
  (`worker/src/merge.js`) now skips a tick older than the reference publish. The
  same rule protects a frozen Yahoo mid-week: the reference value stands.
- **A poll that changes no figure must change no state.** The rates timer re-runs
  every `RATES_TTL_MS`, and on a closed market every fetch returns the same
  table. `sameRates` (`logic/rates.ts`) compares the table and the store keeps
  the previous object when nothing moved, so a poll does not re-render every
  screen for figures that had not changed — the same rule the quotes poll
  follows (`sameQuotes`).
- **Rates refresh on a schedule, not only on launch.** A timer in `AppState`
  re-fetches every `RATES_TTL_MS`, skipping a tick whose cached rate is still
  fresh, and also refreshes on returning to the foreground (a phone asleep for
  hours has a timer that fired or was suspended). The timer only ticks while
  foregrounded, so a backgrounded app does not poll for figures nobody sees. This
  mirrors the quotes timer; do not fetch rates only at launch and leave a stale
  figure on screen.
- **A closed web app is refreshed in the background; a closed phone app is not.**
  The timer above stops when the tab closes, so the web build has its own
  mechanism: `public/sw.js` handles a `periodicsync` event (tag `rates-refresh`),
  requested from `index.html`, writing the *raw* feed body to Cache Storage for the
  app to normalise on open — Chrome and Chromium only; Safari and Firefox have no
  Periodic Background Sync. **Native has none, deliberately.** It used to register
  an `expo-background-task` on start; that registration killed the app before its
  first screen (see the trap below), so the library and `expo-task-manager` are out
  of the build and `logic/ratesRuntime.native.ts` only caches. A device refreshes
  on open and on returning to the foreground, which is what the app relies on
  anyway. The worker must not parse the feed; the rate inversion stays in
  `rates.ts`, in one place. `tests/sw.test.mjs` pins the web names, and
  `tests/nativeStartup.test.mjs` pins that no task is registered.
- **Where a fetched rate is kept differs by platform, behind one seam.** Web uses
  Cache Storage (the only store the page and a service worker share — a worker has
  no `localStorage`); a device uses SQLite (`expo-sqlite`, the stack's database,
  so the rate blob sits where the data will). `logic/ratesRuntime.ts` is the web
  copy and `.native.ts` the device copy, resolved by Metro; the store imports one
  name and never asks which platform it is on. The reader accepts either a raw
  feed body or a normalised `Rates`, and a row that will not parse costs one
  fetch rather than taking the app down.

### Storage

- **A failure's detail must survive the failure, and the log must never become
  one.** Two rules, both learned the hard way. (1) `loadRates` used to catch the
  feed error itself and return the seed, so the caller's `.catch` never fired and
  an outage left no trace anywhere — the app said "offline estimate" and nobody
  could say why. A deliberate fallback now reports *why* it fell back
  (`onFailure` / `onSymbolFailure`). (2) The log is written through to storage,
  because the failures worth reading are the ones that end in a reload or a
  crash; but a failed write, a corrupt stored value or a full quota costs the log
  and nothing else. Never let `logDiagnostic` throw, and never let
  `attachDiagnosticsStore` refuse to open the app.
- **A wipe writes an empty ledger; it never deletes the dataset.** `loadData`
  reads an absent key as a first run and writes the sample back, so a wipe that
  removed `allfold.data.v1` came back showing £21,544 of demo money — the exact
  opposite of erasing the user's records. `startEmpty` leaves a valid,
  `seeded: false` ledger, which is what "Clear all data" already does; a wiped app
  and a cleared one are the same state.
- **A wipe removes the vault *before* it writes, and writes to the raw backend.**
  Writing the empty ledger through the secure store while unlocked *seals* it;
  removing the vault afterwards then leaves ciphertext nothing can open, which
  reads as corrupt and reseeds the sample. Order: `inner.remove(VAULT_KEY)`,
  `secure.lock()`, then `startEmpty(inner)`. `tests/wipe.test.mjs` pins it.
- **`KeyValueStore.remove` must drop the decrypted copy too.** The secure store
  caches plaintext per key while unlocked, so a `remove` that only cleared the
  backend would leave the ledger readable in memory — a wipe of the disk and not
  of the process. Both backends implement `remove`; the SQLite `DELETE` is tested
  against a fake because no browser test reaches the device path.
- **`unused: undefined` is not the same as an absent key.** `deepStrictEqual` fails
  on it, and so does a byte-for-byte round-trip. `toStored`/`fromStored` omit the
  field rather than write `undefined`.
- **An optional flag that means "on" only when present must be *deleted*, not set
  false, to clear it.** `excluded` is stored as an absent key when false, so a
  merge that spreads the old row first (`{ ...a, ...(flag ? { flag: true } : {}) }`)
  leaves a stale `true` in place and the toggle can never be turned back on. The
  merge has to drop the key: `updateAccount`/`updateHolding` route through
  `applyExcluded`, which deletes it when the patch is `false`.
- **A transaction with no account is dropped.** It has no currency, so it cannot be
  a minor unit of anything, and guessing one is a silently wrong figure.

### A native start-up crash cannot be caught, so it must not be possible

- **Registering a native background task killed the app on start-up.** The first
  builds that reached a phone opened the splash and then died, with Android saying
  the app "closed because it has a bug" — a **process** death, not a JS error, so
  the `ErrorBoundary` and the guarded `index.js` import could neither catch it nor
  report it. It was found by bisecting with throwaway builds: an empty `App.tsx`
  with every optional native module removed opened; the real app minus
  `expo-sqlite`, `expo-background-task` and `expo-task-manager` opened; the real
  app plus SQLite alone opened; the full app did not. The difference is the
  background-task registration at start-up, and it is gone. **Do not re-add
  `expo-background-task` or `expo-task-manager` without testing on a real device
  first** — a start-up native crash cannot be caught in JS, and the web preview
  cannot show it.

- **A default day of `DEMO_TODAY` is a trap, and one shipped.** `currencyTotals`
  defaulted its `today` to the demo's 6 November 2026, and the Wallets hero and
  the currency screen both called it without a date — so "This month" was
  November 2026 for every user, for ever, while the hero's balance (all-time)
  moved normally. A fresh ledger with one £3.20 entry read "-£3.20" beside
  "Out -£0.00", which looks like the entry was not recorded. The parameter is now
  required and both callers pass `data.today`. Any new "this month" figure must
  take the day from `data.today`; a default that is right for the fixture and
  wrong for the user is worse than no default.

- **A poll that changes no figure must change no state.** Yahoo is polled once a
  second, and `setQuotes(newBatch)` with a freshly-built object rebuilt `data`
  (which `withContext` derives from quotes) and re-rendered every screen once a
  second for numbers that had not moved — the app was visibly busy while nothing
  was happening. `sameQuotes` (`logic/quotes.ts`) compares the batches and an
  unchanged one is dropped; the batch timestamp is deliberately not compared,
  because it differs on every poll and is not a figure. `loadingQuotes` is a
  first-load flag too, not a poll flag: flipping it each second is the same bug
  with a smaller footprint. Measured after: 54ms of script across four idle
  seconds on the Invest tab.
- **The two figures belong to the chip, and they measure profit, not the
  account.** The pair under ACCOUNT VALUE is the span's own gain and return —
  `LAST 24H` / `LAST 1W` / `YEAR TO DATE` / `ALL TIME` beside `RATE OF RETURN` —
  so browsing the curve moves them. The gain is `(value - cost)` now less
  `(value - cost)` at the span's first point, because a deposit raises the value
  and is not a profit; the return divides by the money at work when the span began
  plus anything paid in since. `HistoryPoint` therefore carries `cost`, built from
  each trade's own cash (`qty × price + fee`) as a running total, and the day is
  measured against the feed's previous close rather than against the newest
  recorded observation. Measured: ALL TIME £9,647.94 / 24.5%, LAST 24H −£430.14 /
  −0.9%, YEAR TO DATE £9,578.22 / 24.3%.
- **A tab is mounted once and then kept, hidden, like a pushed screen.** Unmounting
  it on a tab tap rebuilt the whole screen on return — the Invest card's curve
  included, which meant a fresh mount, a measured layout and a rebuilt path every
  time the tab was opened, and that is what read as a re-render between tabs.
- **A chart must never be handed fewer than two points.** `Sparkline` indexes
  `vp[vp.length - 1]` to close its fill, so an empty series threw inside render
  and the card vanished; it now returns `null` first (after the hooks, never
  before). The Invest screen picks its series best-first — the window's own bars,
  then the daily closes, then the curve rebuilt from trades — and only accepts one
  with a shape, so a window whose bars have not arrived draws the daily market
  rather than nothing.

### Hermes is not a browser

- **A web global used in shared `logic/` must be feature-detected, and the
  fallback must be tested.** `argon2.ts`'s yield used `new MessageChannel()`
  unguarded, on the comment's claim that it "exists on the web, in Node and in
  React Native". It does not exist in Hermes: on the phone, **every passphrase
  and every encrypted backup threw `Property 'MessageChannel' doesn't exist`**
  while the web build and the suite — both of which have it — stayed green. The
  fix keeps `MessageChannel` as the fast path (~0.01ms a round trip, where
  `setTimeout(0)` is clamped to ~4ms) and falls back to `setImmediate`, which
  React Native does provide and which yields without the timer clamp.
- **Test it by deleting the global.** `tests/argon2.test.mjs` removes
  `globalThis.MessageChannel` and runs the real default yield; with the guard
  taken out the test fails with the phone's own error. A comment claiming a
  global exists on every platform is not evidence — the device is.
- The same class as `adjustsFontSizeToFit` and `snapToInterval`: the browser
  preview cannot show a missing Hermes global, so a green web build says nothing
  about the phone.

### There is one key, and it is the device's

- **A key change must re-encrypt, not merely seal the plaintext.** `setup` used to
  seal only values still in the clear, so on a phone — already sealed under the
  keystore key — nothing was re-sealed and the next open decrypted with the wrong
  key and said **"This data is damaged, so it cannot be opened."** A passphrase is
  gone now, but the rule is not: any future key rotation has to re-encrypt every
  sealed value from the key in force, which is what `resealAll` does.
- **The browser cannot show a keystore bug.** It has none, so everything looks
  right there. `tests/secureStore.test.mjs` and `tests/deviceKey.test.mjs` run the
  real store against a fake keystore; `openDevice` → `enableDevice` is the launch
  sequence, and `openDevice` alone only opens an existing key and returns false on
  a first run.

### The lock screen has no app store above it

- **The gate puts `LockScreen` outside `AppProvider` on purpose** — mounting the
  store against a sealed ledger would seed the sample over it — so anything the
  lock screen draws with must not read `useApp`. `useT` did, for the language, so
  **the moment a passphrase was set, the next lock threw `useApp must be used
  inside AppProvider`** and the `ErrorBoundary` showed "Something went wrong".
  It had never been caught because that was the first time the lock screen had
  ever been rendered: the passphrase path itself had been broken on the phone
  until the Hermes fix above.
- **`useT` reads `useAppOrNull()` and falls back to `allfold.language`**, which is
  in `BOOTSTRAP_KEYS` for exactly this: the lock screen has to speak the user's
  language before anything can be decrypted. A screen still wants `useApp`.
- Anything above the gate may read `SecurityProvider` and `ThemeProvider` only.
  A hook a screen uses must therefore have a fallback for "no store", not an
  assumption that one exists. `tests/lockScreen.test.mjs` scans `App.tsx`,
  `LockScreen.tsx` and `useT.ts` for `useApp(` and pins the bootstrap key.
- **The lock screen cannot be reproduced in the browser**, because a browser has
  no keystore and `lock()` is a no-op there. Drive it on a device, or in a test
  against the fake keystore.

### Figures and privacy

- **Every displayed amount goes through `figure(v, cur, room)`** — never `fmt()` or
  `abbr()` directly. `fmt()` and `abbr()` are internal: `figure()` calls `fmt()` to
  measure and `abbr()` to build the shorthand.
- **`figure()` makes two decisions, in order:** (1) if the full figure is wider
  than `room`, shorten it whatever the setting says — a clipped number is worse
  than a short one; (2) otherwise shorten only if "Short numbers" is on *and* the
  amount is at least `BIG` — **1,000**, which is the owner's number. A four-digit
  figure already crowds a hero or a row on a narrow phone, so the floor is a
  thousand, not ten thousand: £1,850 is "£1.9k", and only a figure below a
  thousand stays exact (£950 is not "0.9k"). `tests/money.test.mjs` asserts
  `BIG === 1000` and both halves of that, so raising it back is a red suite.
- `room` is `HERO_ROOM` (12) for the big number on a card, `ROW_ROOM` (15) for a
  list row. `heroFigure()` is `figure()` plus the exact value in brackets, so a
  shortened hero total never hides the real number.
- **`figure()` reads a module-level `defaultShortNumbers`** set by AppState, so the
  setting applies app-wide without threading it through ~50 call sites. An explicit
  argument still wins; a too-narrow `room` still forces shortening. This is a
  deliberate exception to the "no ambient state" rule in `logic/money.ts`.
- **It is set during render, not in an effect.** An effect runs after the first
  paint, so finishing onboarding with "Short" chosen painted the Wallets hero once
  as "£31,435.95" and only corrected on the next unrelated re-render. Anything that
  must hold for the *first* paint cannot be an effect.
- **`adjustsFontSizeToFit` does nothing on the web build.** Do not rely on it; size
  the text instead. The donut centre does this via `donutFigureSize` in
  `logic/money.ts`, which is pure and tested. A `maxWidth` cap with
  `overflow: hidden` clips the figure and reads as off-centre.
- **Every figure must be a `Figure` or inside `MaybeHidden`.** A new money string
  added as plain text silently escapes the privacy blur. Charts count: the donut
  ring, the trend bars/lines and any in-chart axis labels are figures too. The
  audit is `Figure`-wrapping the value, not eyeballing the screen.
- **Figures blur exactly once.** `Figure` (and `AmountText`, which wraps it) blurs
  its own text. `Row` must not wrap its `amount` slot in `MaybeHidden` again — a
  doubled blur layer made a row's figure darker than a hero's.
- **Hide-figures blur: `filter`, not `BlurView`.** `Figure` applies CSS
  `filter: blur(9px)` to its `Text`; `MaybeHidden` does the same to charts (11px).
  `expo-blur`'s `BlurView` was tried and removed: it is a backdrop-filter, so it
  blurs a **rectangle** of whatever is behind it, giving a hard-edged grey box. The
  blur must go on the `Text` itself, never on a wrapping `View`: a `View` inside
  `<Text>` is invalid on native, and `Figure` is used inline inside `<Text>` in
  `HoldingScreen`. RN supports the `filter` style on iOS and Android since 0.76, so
  this hides figures on a device too rather than failing open.
- **The hide-figures blur must not cover the app bar.** The overlay swallows taps,
  and the eye that turns hiding off lives in the bar — blur the bar and figures can
  never be shown again. `Screen` renders the bar outside the blur. Do not move it
  inside.
- **Chips that show an amount need `labelNode`.** `Chip` takes `label` for the
  accessibility name and an optional `labelNode` for what is drawn, so a
  figure-bearing chip can pass a `Figure`. Pass both; they must not drift.

### UI and layout

- **The date wheel is a drum of its own, not a `ScrollView` — and that is the
  fix for "the wheel does not turn on a phone".** It was a `ScrollView` with
  `snapToInterval`, then also with CSS scroll-snap on the web, and on a device
  none of the three columns could be turned at all. Three repairs to that
  arrangement each fixed one theory and left the next (the sheet's body
  responder stealing a downward drag, a `scrollTo` issued before the rows were
  measured, the nested-touch flag), because the fault was the arrangement: a
  scroller nested inside two others is fought over by Android's responder system
  and nothing about which view wins is obvious.
  `Wheel` now owns its gesture from **pointer events** — a separate stream from
  the responder system, so neither the row's `Pressable` (which claims a touch on
  start) nor the sheet's body (which claims a drag) can take it — and moves an
  `Animated` offset itself, snapping to a row on release. There is no scroller,
  no `snapToInterval`, no `scrollTo` and no measurement to wait for. The web build
  runs the same handlers, so a browser drag exercises the phone's code rather than
  a lookalike.
  One trap found while getting there: a row's `Pressable` fires `onPress` **on
  release even after a drag**, which undid every turn by re-selecting the row the
  finger started on (`dragged` is the flag that tells them apart). The sheet no
  longer competes for the gesture at all — its pan is on the header — so there is
  nothing left to skip.
- **A drum builds only the rows near the band — 300 rows is what "slow" means.**
  A date picker is three wheels, each three copies of its column: 31 + 12 + 57
  rows, so **300 rows of `Animated.View` + `Pressable` + `Text`**, every one
  carrying two interpolations that the JS driver restyles on each frame of a drag.
  On a desktop browser that is free; on a mid-range Android phone it is the whole
  feel of the picker. `Wheel` now mounts only
  `wheelWindow(centre, count, half, WHEEL_WINDOW_PAD)` (`logic/wheel.ts`, tested)
  — 11 rows a column — and a spacer of `first * rowH` stands in for the skipped
  rows, so **row `i` still sits at `i * rowH`** and every fade, scale and tap
  target is unchanged. Measured in the browser at 4× CPU throttle: rows 300 → 33,
  DOM 1332 → 534, panel mount 434 ms → 150 ms, worst frame in a drag 183 → 33 ms.
  Three rules:
  - **The window is additive to the coordinate space, never a re-indexing.** Rows
    numbered from the window start would move every interpolation and the settle
    jump with them, and break the copy re-centring.
  - **The window follows the scroll from the `scroll` listener**, re-computed only
    when the drum passes its inner edge — a few state updates per drag, not one
    per frame. `moveDrag` alone is not enough: the settle spring moves the drum
    with no pointer events.
  - **The columns' item arrays must be stable.** `DateField` memoises
    `dayItems`/`yearItems` (`MONTH_ITEMS` is module-level) because a fresh array
    per render reaches `Wheel` as a new prop, rebuilds its row list and defeats
    `WheelRow`'s memo — the same class of cost as the row count itself.
- **A web drag ends on a window `pointerup`, not on the element's.** A mouse drag
  that travels past the drum's box releases outside it, and
  react-native-gesture-handler's web path listens on the element, so nothing ended
  the gesture: the column stayed mid-turn, never settled and never committed the
  row under the band — a wheel that looks like it has stopped working. The phone
  is fine (a native pan reports its end wherever the finger is); the web now
  finishes the drag from the last position the pointer reported (`lastY`).
- **A wheel rests on an exact row, so "a nudge commits nothing" is the snap, not a
  tolerance.** `wheelSnapIndex` (`logic/wheel.ts`) rounds an offset to a row and
  clamps it to the column's ends; a nudge shorter than half a row lands back on
  the row it started on. The older `settledWheelIndex` refused a rest that was not
  within a quarter row of a boundary, because a `ScrollView` could come to rest a
  few pixels off — with the drum there is no such rest. Do not reintroduce a
  scroll offset into the component.
- **A date's `minDate`/`maxDate` bound the *day*, and `minDate` also raises the
  year column's floor.** `wheelDateAllowed` dims and refuses an out-of-span day
  while still drawing the neighbours for context. The span is `wheelYearSpan`, and
  both of its rules were got wrong in turn, in opposite directions:
  - **`minDate` must raise the floor.** The day-it-happened picker is bounded by
    the term's maturity; leaving the floor at 1970 offered 56 years the day grid
    refused, so reaching the one usable year was the whole job.
  - **A one-row year column is not automatically a bug.** A field bounded inside
    a single year legitimately shows one row. An earlier fix mistook that for the
    collapse and stopped `minDate` raising the floor at all, which brought the
    decades of dead years back — and was reported as exactly that.
  - The floor can never sit above the ceiling; when it would, the floor lifts the
    ceiling with it, or the column renders nothing.

  A field with no `maxYear` is past-only and stops at today; a future-dated field
  (a maturity, a dividend pay date) must pass `maxYear` or it cannot reach next
  year. **An empty picker opens on today's year clamped into the span, not on the
  newest year** — a maturity capped 30 years out used to open on 2056 with 30
  years of scrolling between the user and this year. Both functions are in
  `logic/wheel.ts` and tested in `tests/wheel.test.mjs`.
- **A wheel turn must not commit a date the field forbids.** `pickYear` and
  `pickMonth` clamp the day and *then* check `wheelDateAllowed` before emitting;
  only `pickDay` used to check, so turning the year to an earlier one wrote a date
  the field's own `minDate` refused, leaving the day grid dimmed around a value
  that had already landed.
- **A new term always runs forward, and a past maturity is refused, not clamped.**
  `customTermDays(on, maturity)` (`logic/term.ts`) returns the span or `undefined`.
  The screen floored it with `Math.max(1, …)`, so picking a date before the
  rollover silently recorded a **one-day term maturing in the past**. The screen
  now refuses with a sentence, disables the confirm, and clears a maturity that a
  moved rollover day has stranded. The rule lives in `logic/` because a screen is
  not a guard.
- **`CappedList` caps *per list*, so a screen with many lists is not covered.**
  Budgets stacked seven (budgets, planned payments, goals, and four invoice groups)
  before goals and invoices moved to their own pages; at the default 50 each four
  populated lists mounted 200 rows — measured
  2,088 DOM nodes and a 489ms freeze at 4x CPU throttle, over the 2,000 budget.
  The fix is a lower `initial` per list (20 live, 10 settled), not a new component:
  the cap is a view limit, so "Show more" still reveals everything. When you add a
  list to a screen that already has several, check the screen's *total*, not the
  list.
- **`accessibilityRole` must be a value React Native accepts *natively*; a
  web-only role crashes Android.** The prop is typed `| string`, so `tsc` never
  objects, and React Native Web silently ignores an unknown role — so the web
  preview cannot show the fault either. Android does not ignore it:
  `BaseViewManager.setAccessibilityRole` calls `AccessibilityRole.fromValue`,
  which throws `IllegalArgumentException: Invalid accessibility role value`
  (`ReactAccessibilityDelegate.kt`), surfacing as **"Error while updating
  property 'accessibilityRole' of a view managed by: RCTView"** and taking the
  screen down. The tab bar carried `accessibilityRole="navigation"` — a role that
  exists only in RNW's web `Role` union — so finishing onboarding (which mounts
  `TabBar`) crashed the app on a device while the browser looked fine. Web
  landmark roles belong on **`role=`**, which parses through Android's *separate*
  web-`Role` enum where `NAVIGATION` does exist (and RNW maps `role` first, so
  the browser still gets a real `<nav>`). `tests/a11y.test.mjs` scans every
  `accessibilityRole` literal against RN's native enum and pins the tab bar to
  `role="navigation"`; it fails, naming file and line, if one comes back. When
  adding a role, check it against `ReactAccessibilityDelegate.kt`'s
  `AccessibilityRole` enum, not the TypeScript type.
- **A message about a lock-screen action cannot live on the lock screen.** The
  wipe *unlocks* the app, so `LockScreen` is unmounted by the time its `error`
  line would be drawn: the user was left with an empty ledger and no word of
  explanation, which reads as a bug. The wipe raises `wiped` on `Security` and
  `WipedBanner` draws it in the root frame beside `SaveErrorBanner`. It is
  dismissible, unlike a failed save — the data is already gone and there is
  nothing to fix, so it is a fact to acknowledge. `tests/wipe.test.mjs` scans the
  source so it cannot be moved back onto the lock screen.
- **`ui/components.tsx` cannot import `Button` from `ui/forms.tsx`.** `forms.tsx`
  imports `Chip`/`CappedList` from `components.tsx`, so reaching back closes an
  import cycle. A small control needed inside `components.tsx` is a `Pressable`,
  not a `Button`.
- **A render throw is a black screen, so there is an `ErrorBoundary` at the
  root.** React unmounts the whole tree when a render throws and nothing catches
  it, leaving `#root` showing its own background — `#0b0e14`, near-black, there to
  stop a white flash on a dark-first app. A crash therefore looks *exactly* like a
  bundle that never loaded: a blank page, no message, nothing to report. That is
  what "the screen goes black after onboarding" turned out to be, and it cost an
  afternoon spent chasing service workers and cache headers before anyone read the
  console. `ui/ErrorBoundary.tsx` wraps every provider in `App.tsx`; it shows what
  failed, keeps the message short, and leaves the full stack in the console. It
  reads the colour scheme through `useColorScheme`, not `useTheme`, because it
  sits *outside* `ThemeProvider` — a boundary that needed the theme to draw
  itself could never report a theme that threw. Do not remove it.
- **A test that searches base64 for a short word is testing the alphabet.**
  `backup.test.mjs` asserted an encrypted file contains no wallet name, and
  "Euro" is four letters: 384k characters of base64 spell it about once in fifty
  files, so the suite went red roughly 1.5% of runs for no reason — measured
  6/400. Search the **decoded bytes** for a *quoted* name (six bytes; a chance
  match cannot happen), and build the plain payload with the **same `savedAt`**
  as the sealed one, or the whole-payload check compares two payloads that
  differ by a millisecond and passes over a file that sealed nothing. Prove it
  catches a leak: hand the same assertions an envelope whose `ciphertext` is the
  plain payload and watch all three fire.

- **`tsc` is the guard against this class of bug; the bundler is not.** Expo
  bundles an undefined name happily — it is only resolved at runtime — so the
  failure appears as a black screen, not a build error. Two commits in a row on
  `main` shipped this exact shape (`walletValue`, then `claimsSheetDrag`: a
  function defined in `logic/gesture.ts` and never imported into `ui/forms.tsx`).
  `npm run typecheck` names either in one line. If a branch was cut before a fix
  landed, re-check the file against `origin/main` before "fixing" it again.

- **A tap on the Insight strip is not a drag, and the bar's touch flags must say
  so.** `onTouchStart` on the strip wrapper sets `userDriving` and `selfDriven` so
  a finger turning the titles is not fought by the pager's `follow` listener. A
  tap fires that same touchstart and then never scrolls the strip, so the settle
  timer that clears them never runs — the listener bailed for good and the tapped
  title turned blue while the row stayed put (measured: scrollLeft 429 before and
  after a tap on Assets, Assets blue, Summary still under the chip). The press
  handler now clears both before `onSelect`. **A mouse click never reproduces
  this**: `onTouchStart` does not fire, so the strip follows and the bug looks
  absent — test it with `page.touchscreen.tap` on a title that is on screen, not
  `.click()`, and not on an off-screen copy (its box has a negative x).
  `tests/insightStrip.test.mjs` pins both halves: the tap clears the flags, the
  listener keeps its own guard.
- **A pager move must keep every slot it is using mounted — and a swipe is not a
  tap.** The Insight pager builds the active page and its two neighbours. Two
  separate bugs lived here, and fixing the first hid the second:
  1. **The departing slot.** A tap sets `page` to the destination immediately (the
     strip and chip must show where the row is going), which on a wrap swings the
     build window to the far end of the ring — so the slot the row was still
     visibly sitting on fell outside it, unmounted, and painted **blank for the
     whole flight**. That blank page sliding away is what "chunky" meant; frame
     timing was a clean 16.7ms throughout and the strip's title motion measured
     identical on wrap and non-wrap, so it was never a stutter.
  2. **The swipe path.** A swipe reaches `onScroll`'s wrap branch **without
     `goTo`**, so it never recorded a departing slot. Pinning only in `goTo`
     fixed every tap and left a real touch swipe blanking half the screen for 35
     frames. Both paths must pin: `goTo` pins `Math.round(from)`, the wrap branch
     pins the neighbour it came from (`i === LAST_SLOT ? i - 1 : i + 1`).
  `builtSlots` in `logic/stripBand.ts` owns the mount set: the window **plus**
  every pinned slot. Three rules, each of which was got wrong once here:
  - **Pinning is additive**, never a replacement for the window.
  - **Every path that clears `jumpSlot` must clear `fromSlot`**, or the pin leaks
    and a fourth page stays mounted for ever.
  - **During flight the window follows the slot the row is on, not the page it is
    going to** (`windowActive = fromSlot === null ? page : fromSlot - FIRST`).
    Anchoring on the destination mounted three heavy page bodies at the far end of
    the ring in one commit — 55-107ms of blocking that stalled the first frames
    and then made the motion lurch. Anchored on the departing slot, everything the
    flight needs is already mounted, so a wrap costs **no mounts** (peak 3 pages).
  The duplicate-looking build during a wrap is **correct**: one slot is the copy
  being travelled to and the other is where it settles. Do not "de-duplicate"
  them by page index — that blanks the screen.
  **Verify with real touch input** (`Input.dispatchTouchEvent`), not `mouse` and
  not only chip taps: the mouse path never exercises the swipe wrap, which is how
  bug 2 survived a full tap-based sweep. A screencast (`Page.startScreencast`)
  diffed frame to frame is the check that actually sees a blank page.
- **Long lists render through `CappedList`, never a bare `.map`.** The app has no
  `FlatList` (each screen is a `ScrollView`), so mapping a whole ledger mounted
  every row: opening an account with a just-imported 3,000-row history built
  ~30,000 nodes in one commit and froze the screen for seconds — taps that landed
  during the freeze were swallowed, which is what "the buttons are slow" turned out
  to be. `CappedList` (`ui/components.tsx`) paints the first 50 rows and reveals 50
  more per "Show more", showing how many are held back. The cap is a *view* limit,
  never a data one. Use it for any list that can grow without bound — account and
  currency transactions, a holding's trades, a currency ledger's **accounts**, and
  Insight's **"What is due" forecast** (a bare `.map` there built 27,250 nodes and
  a 4.8 s freeze at 4× CPU with 3,000 planned payments). A list already bounded by
  the logic (Insight caps its *transaction* list at 40; the import preview shows
  8) needs no change — but a screen can hold one capped list and one bare one, so
  `tests/listCaps.test.mjs` now asserts the **specific** list, not merely that the
  file uses the cap somewhere (a file-level check passed `CurrencyScreen` through
  its transactions while its accounts stayed uncapped).
- **A closed term is not a position, and `holdingsByType` must not sort by one.**
  A redeemed term still reports a face value through `holdingPrice`, so its
  group's `sortValue` was inflated and the Invest list put a group showing £3,665
  above one showing £5,534. `sortValue` skips `hasMatured` terms and keeps
  excluded ones (that stability is what the "excluding a holding does not move its
  group" test pins). Two groups disagreeing with their own figures is what a
  demo-only regression looks like before it reaches a user's own ledger.
- **A screen that lists accounts reads `accountValues(data)`, not `accountValue`
  per row.** `accountValue` rebuilds the counted-holdings set and rescans every
  holding on each call, so calling it once per row is O(accounts × holdings) — the
  wallets screen froze ~1.8 s at 4× CPU with 3,000 rows while painting only 148
  nodes, so the DOM budget could not see it. `accountValues` (`logic/finance.ts`)
  groups once and returns a `Map<accountId, value>`; `accountValue` remains for the
  single-account case and both share one arithmetic path, so a row and the
  account's own screen cannot disagree.
- **The Insight pager's side margin is split in half — and both extremes are
  bugs.** Three states have shipped, so read this before touching it:
  1. **All of it on the page content** (`paddingHorizontal: metric.pad`): at rest
     fine, but mid-slide the outgoing page's right padding met the incoming
     page's left padding and opened a `2 x pad` (36px) full-height channel of
     bare `theme.bg` — near-black in dark theme, white in light. That is "a black
     background between Summary and Balance", and it was measured on all six
     swipes in both themes.
  2. **All of it on the pager** (`marginHorizontal: metric.pad`, page content
     with no inset): the channel closed and the cards **welded into one
     full-bleed slab** — measured mid-swipe, card A ran `[-112, 242]` and card B
     `[242, 596]` in a 420px viewport: no gutter, no side margin, and it read as
     the spacing having been dropped entirely.
  3. **Halved, which is what ships:** `marginHorizontal: metric.pad / 2` on
     `pagerWrap` and `paddingHorizontal: metric.pad / 2` on the page content. A
     card is `metric.pad` from the frame at rest *and* `metric.pad` from its
     neighbour mid-slide — the same number at every point of the gesture, so
     nothing changes width or loses its margin as the row turns. Verified
     mid-swipe: card A `[-112, 242]`, card B `[260, 614]` — an 18px gutter.
  `tests/insightPager.test.mjs` pins the halves; a whole `metric.pad` on either
  one fails it, naming which fault comes back.

- **The Insight pager builds only the active page and its neighbours.** A
  horizontal `pagingEnabled` `ScrollView` maps every page into the row, so
  without the guard the Outlook page's forecast list was constructed on the first
  paint while the user was still on Summary — paying its multi-second freeze
  before any swipe. The slot is still rendered at full width, so the paging
  geometry is unchanged; only the body is held back (`Math.abs(i - page) <= 1`).
- **A page inside the horizontal pager needs a measured height, or it cannot
  scroll vertically.** A horizontal `ScrollView` sizes its children to their
  *content* on the cross axis, so a page `View` given only `width` had no height
  to constrain the vertical `ScrollView` inside it (`flex: 1` with nothing to
  fill). The inner scroller grew to its full content height instead of capping at
  the viewport: on the demo ledger Spending measured `scrollHeight 3296` against
  `clientHeight 3296` inside a 500px window, so the page looked complete and
  nothing scrolled — the wheel and the finger both did nothing, with no error to
  show for it. `pagerWrap`'s `onLayout` now records **height as well as width**
  and each page slot is `{ width, height }`, which caps the inner scroller at the
  visible height (3296 / 500) and gives it something to scroll. The pager renders
  only once both are known. This is a cross-axis layout fact, not a pager quirk:
  any scroll view nested in a horizontal one needs the same treatment. Both axes
  are verified together (touch swipe advances one page, wheel moves the page
  below it), because a fix for one can silently disable the other.
- **The pager is circular, by carrying a copy of the far page at each end.** The
  row is `[Balance] Summary Assets … Balance [Summary]` — seven slots, the six real
  pages at slots 1–6. Without the copies a swipe off either end produced no scroll
  at all: the row is at its limit, the browser clamps the gesture, `onScroll` never
  fires and there is nothing to react to. The copies give each end somewhere to
  land; settling on one jumps to the real page at `(p + FIRST) * width` with no
  animation, so the row is never left parked on a copy and the strip always names a
  real page. `pageBody(name)` is shared by the pages and their copies, so a copy
  cannot drift. **The jump must wait for the scroll to settle** (`SETTLE_MS`,
  160ms — longer than react-native-web's own 100ms end-of-scroll timer): jumping
  inside the first `onScroll` was overridden by the rest of the browser's fling,
  which carried the row on to another page; the timer is re-armed by every scroll
  event, so it fires only at rest.
  **The lazy-build guard composes with the copies:** the neighbour rule is
  `|i - (page + FIRST)| <= 1`, which at the two ends resolves to the copy, so a
  wrap always has a real page to land on and a copy is only built while the page it
  duplicates is off screen — the two are never mounted together.
  **Opening off-centre needs a layout effect, not `contentOffset`:** the row must
  start on Summary at slot 1, but react-native-web strips `contentOffset` (it is in
  `ScrollViewBase`'s `_excluded`), so a `useLayoutEffect` keyed on `width` places
  the row before the first paint. Sampled from the moment Insight opens, it never
  flashes the leading copy. Do not "simplify" this back to `contentOffset`.
- **Testing a swipe in headless Chrome needs a fresh context per case.** Chrome's
  own swipe-to-go-back turns any rightward drag into a history navigation, so a
  page that has one entry in its back stack leaves the app for `about:blank`
  mid-test and every later read returns `null` — it looks exactly like a broken
  pager. It is not app behaviour: a right swipe on the Wallets tab, which has no
  pager at all, does the same. `overscroll-behavior-x: contain` on the scroller
  does not prevent it. Give each swipe scenario its own `browser.newContext()`, or
  the assertions after the first right swipe are meaningless.
- **The Insight pager's `page` and its scroll must not both be authoritative.**
  `goTo` sets `page` so the target slot is built before the row slides into it,
  but the scroll events that follow are that same tap's animation: for the first
  half of the travel they round to the page being *left*. Unguarded, `onScroll`
  re-committed the old page on every one of those events, so a single tap built
  its slot three times (`0,1,2 > 1,2,3 > 0,1,2 > 1,2,3`) and cost 232ms of script
  at 4x CPU with 3,000 rows. The fix is `navSlot`: `goTo` records the **slot** it
  is scrolling to (a slot, not a page — a tap may land on a copy at either end),
  and `onScroll` returns early until the row actually reaches that slot. It must
  be cleared in the wrap branch too, which returns before the normal path. Do not
  "simplify" this by dropping the eager `setPage` instead: the target slot then
  is not built yet and the row slides into an empty page on a multi-page tap.
- **Memoise Insight's derived block, and only then `React.memo` the pages.**
  `memo` alone does nothing here: `totalsByCurrency`, `txInRange`,
  `monthlyTrend` and `plannedCurrencies` each return a fresh array, so every
  render hands the pages new props. The `useMemo`s are what give the props stable
  identity. Measured together with the `navSlot` fix: 232ms → 67ms per tab tap.
- **Do not move `compare`/`pastDate` into `SummaryPage`, or `trendStyle` into
  `CashflowPage`, to "scope" them.** They read as page-local, but the circular
  pager unmounts a page when you leave it: Summary's real slot (1) is built only
  for pages 0, 1 and 5, and leaving for Balance mounts the **copy** at slot 7
  instead. Local state would be silently lost on that trip. They are screen state
  for as long as the pager has wrap copies.
- **The tab bar adds the device's bottom inset, and the floating button adds it
  too.** A phone draws over the app along the bottom edge — the iOS home
  indicator, the Android gesture pill, the three-button navigation bar — so a bar
  of a fixed height has its labels underneath those buttons. `metric.tabbar` (74)
  is now the *tab row's* height only: `TabBar` renders `height: metric.tabbar +
  insets.bottom` with `paddingBottom: insets.bottom` on the row, and the floating
  button's `bottom` is `metric.tabbar + insets.bottom + 12`, because it is
  positioned inside the bar's box and would otherwise sink into the new padding.
  The inset is padding on the **row**, not on the bar box, so the button's
  `bottom` is measured from one unambiguous edge. Insets come from
  `react-native-safe-area-context`, whose `SafeAreaProvider` wraps the app in
  `App.tsx` **outside** `SecurityProvider` — the lock screen is drawn before any
  other provider and needs the same figure. The web build needs this as much as a
  device does: `public/index.html` sets `viewport-fit=cover`, so an installed PWA
  paints under the home indicator. `tests/safeArea.test.mjs` pins the two figures
  together, because the web preview measures a zero inset and cannot show the
  fault.
- **A screen with no tab bar adds the inset itself.** Onboarding is a wall with a
  pinned footer — the primary button is the last thing on screen and has no bar
  under it — so the footer reads the same inset: `paddingBottom: FOOTER_PAD +
  useSafeAreaInsets().bottom`, with `FOOTER_PAD` shared by the style and the
  render so the base air is written once. Without it the button sits under the
  home indicator, which the browser cannot show because it measures zero. Any
  future full-screen surface with a bottom-pinned control (a wizard, a player, a
  full-bleed editor) needs the same line: the tab bar's fix does not travel to a
  screen that is not inside it.
- **The add button floats above the bar, not inside it.** It is a 56px circle
  pinned to `bottom: metric.tabbar + insets.bottom + 12, right: metric.pad`, so
  its underside sits 12px above the bar's top edge and it overlaps nothing. This
  replaced the old design where
  the button straddled the bar inside a painted notch and the two adjacent tabs
  needed 64px gutters to clear it. Those gutters and the notch are gone: floating
  it clear means no tab can ever be covered, at any button size, so there is
  nothing to re-measure. **Do not reintroduce a notch or a tab gutter.**
- **The phone's status bar is drawn *over* the app, so nothing may sit in its
  band.** Android runs edge to edge: the window extends behind the status bar, and
  the phone paints the clock, the battery and every app's notification icons on
  top of whatever is in the first ~24–40px. The app bar's top gap was a constant
  (`paddingTop: Platform.OS === 'web' ? 10 : 22`) — right on exactly the phone it
  was tuned on, and wrong on a taller bar or one with a camera cut-out beside it,
  where those icons landed on the title. It was reported as "social media icons on
  top of the top bar" and the person who built it could not reproduce it, because
  the icons are the *reporter's* notifications. `AppBar` reads
  `useSafeAreaInsets().top` now and onboarding's `Page` takes the same inset; a
  constant here is the bug. The bottom inset was always handled this way for the
  tab bar — the top never was.
- **The status bar icons' colour follows the app's theme, not the build's.**
  `app.json`'s `userInterfaceStyle: "dark"` fixes it at build time, so white icons
  sat invisible on the light theme's bar and, on the dark one, read as part of the
  app bar. `ThemeProvider` renders
  `<StatusBar barStyle={resolved === 'dark' ? 'light-content' : 'dark-content'} />`
  from the resolved theme, so the lock screen gets it too. Do not set
  `backgroundColor` — Android 15 ignores it. Measured by simulating a 32px inset
  in the web build: the app bar title moved 54 → 86px, onboarding's welcome title
  162 → 194px, and nothing else shifted.
- **Font inheritance.** React Native has no font inheritance; the prototype sets
  Satoshi once on `body` and everything inherits. In RN, text with no explicit
  `fontFamily` falls back to the system face — which rendered half the app in Times
  New Roman. Always import `Text`/`TextInput` from `src/ui/Text.tsx`, never from
  `react-native`. It merges `{ fontFamily: Satoshi }` under the caller's style, so
  a weight override still works. `defaultProps` does **not** fix this: a default is
  only used when the prop is absent, so any caller passing `style` drops the font.
- **No focus ring for a tap; a ring for a keyboard — and `ui/Text.tsx` must not
  set `outlineStyle`.** The product owner asked for the ring gone, because a box
  around the field just tapped reads as noise on a phone. That is a statement
  about *taps*. With no ring at all, a keyboard user on the web build could not
  see which field they were in (WCAG 2.4.7), and the wrapper's inline
  `outlineStyle: 'none'` also beat any stylesheet, so a rule could never apply.
  The ring now lives in `public/index.html` (`#focus-ring`) and is **gated on the
  last input device**: a Tab or arrow key sets `html[data-kbd]`, any pointer press
  clears it, and only the gated rule draws. Measured: tapping an input gives
  `outline: none`, pressing Tab gives `solid 2px rgb(47,107,255)`, and a click
  clears the gate. Do not move the rule back into the wrapper (an inline style
  wins, silently), and do not drop the gate (that puts the box back on every tap,
  which is the thing the product owner objected to).
- **Motion is a hint, never a gate — and it always yields to reduced motion.**
  Transitions live in `ui/motion.tsx` and read their durations from
  `theme.motion` (the prototype's own `.18s` speed and `.22s` sheet rise). A
  screen fades and lifts when the place changes (`ScreenFade` in `Root`), a
  sheet rises, and a figure that changes *shape* eases to it (`Progress`'s fill).
  Two rules: a transition must never delay a readable figure or block a tap, and
  every animation is dropped under `useReducedMotion` (`ui/a11y.ts`) — the change
  still lands in full, it just arrives without the movement. Do not add an
  animation library; the built-in `Animated` API does all of this.
- **`ui/Text` cannot be animated, and the ways round it are all worse than they
  look.** It is a plain function component that applies the Satoshi font and does
  **not** forward a ref, so `Animated.createAnimatedComponent(Text)` compiles and
  then animates **nothing** — an animated component drives each frame through the
  ref it is handed, so with no ref the value jumps to its end state. That reads as
  "the transition is broken", not as a ref bug, and it is easy to ship. Three
  repairs were tried on the Insights strip, and the third is what ships:
  1. **Forward a ref from `ui/Text`.** Works, but changes a component used
     app-wide for one screen's transition. Rejected.
  2. **Stack two copies of the text and cross-fade an `Animated.View`.** Works
     visually, but puts the name in the DOM twice, and the ARIA snapshot then
     read `button "Summary": Summary Summary` — a screen reader announced it
     twice. Rejected.
  3. **`Animated.Text` with the font set explicitly** (`fontFamily: on ?
     font.bold : font.medium`). This is what `StripName` does. It bypasses the
     wrapper, so the font is the caller's job — that is the whole cost, and it is
     one line. It is the only option that animates a single node.
  Check the ARIA snapshot (`locator.ariaSnapshot()`), not just the DOM, whenever a
  text node is duplicated for effect. Measure a tween by sampling
  `getComputedStyle().color` across frames and counting distinct values: a snap
  shows one or two, an ease shows a dozen.
- **The strip follows the page that was *asked for*, not the page that has
  settled.** `page` cannot move during a copy jump — it waits for the wrap, by
  design, so the real page and its copy never mount together. But the strip and
  the active name's colour were also driven by `page`, so they sat still through
  the whole rotation and only began at the wrap: measured, the pages arrived at
  106ms and the name did not start changing until 399ms, finishing at 566ms. The
  user sees the rotation stop and *then* the name change — a delay after the
  motion, which is what "there is still a delay after the rotation" was.
  `shown` is the fix: a second value that moves the instant a page is asked for
  (a tap knows its destination) and is written by the wrap and by a swipe as
  well. The strip reads `shown`; the pager and the build window keep reading
  `page`. A ref (`jumping`) mirrors `jumpSlot` because `onScroll` fires faster
  than React re-renders — with the state alone a scroll event could still read
  the pre-tap value and hand the strip back to the page the tap left.
- **A tapped jump must not wait a swipe's settle.** The Insights pager wraps a
  copy back to the real page after the scroll goes quiet. `SETTLE_MS` (160) is
  sized for a *fling*, which the browser keeps moving after the last event. A tap
  runs `scrollTo`, which has no momentum, so waiting the same 160 ms parked the
  row on the copy for ~250 ms after it had visibly arrived — the pause that read
  as a stutter before the snap. `TAP_SETTLE_MS` (40) is the tap's wait, chosen by
  `jumpSlot === i`. Do not pick it with a "was the last movement a tap" boolean:
  the tap's own scroll events pass through a real slot on the way and clear it,
  so every tap measured as a swipe. Measured after the fix: arrival 328 ms, snap
  396 ms (was 328 → 605).
- **A refusal must mark the box, and a disabled Save must say why.** A save
  that refuses showed one `Notice` at the foot of a sheet that can be several
  screens tall, so the user had to work out which of a dozen inputs it meant;
  a save gated on validity showed a greyed button and nothing else. Both are
  the same dead end. `logic/fieldError.ts` reads the field back out of the
  refusal sentence (`fieldFor` / `errorFor`), and every editor passes its
  `error` through it so the label, the reason under the control and the input's
  border come from the one string. `Button` takes an optional `hint`, drawn
  only while `disabled`, and a validity-gated form names the missing thing.
  **A message about a record that is gone is not a field error** — "That account
  no longer exists." is tested *before* the field patterns, or it would paint a
  box the user cannot fix. Short patterns need word boundaries: `fee` matched
  the name "Coffee". A test reads every `fail(` message out of `mutate.ts`, so
  a new "Enter the …" with no home fails the suite. **Do not reintroduce a
  second local `Button`** — `AddSheet` had a copy identical to the shared one,
  so the commonest path could not have shown a hint.
- **The sheet's pan is on its header, so nothing in the form competes with it.**
  With one pan over the whole surface, a drag that started anywhere in the body
  became the sheet's, and it fought both the form's own scrolling and the wheel
  inside it — which is why a column would not turn. The body now keeps its
  scroll and the header owns the drag; a nested control needs no flag because no
  ancestor is listening. `logic/gesture.ts` and its `nestedTouch` plumbing are
  gone with it.
- **The add sheet needs `flexShrink: 1` on its ScrollView.** The sheet is capped at
  86% height, but React Native children default to `flexShrink: 0` (unlike the
  web), so a taller form overran the cap instead of scrolling and the lower fields
  were unreachable.
- **A sheet's field must clear the keyboard, and the web build needs two
  separate things.** Every editor is a bottom sheet anchored to the bottom edge —
  which is exactly where the soft keyboard opens — so tapping a field near the
  bottom of a form (the budget editor's amount) left it typing blind underneath.
  **One measured number, not `KeyboardAvoidingView`.** The view was tried first
  and covered only part of the cases: on the web react-native-web's copy is a stub
  whose `onKeyboardChange` is empty, and inside a `Modal` on Android it does not
  see the window resize. So `useKeyboardOverlap` measures instead, and `Sheet`
  lifts the whole card by it. The two platforms report in different currencies,
  which is why there are two rules in `logic/keyboard.ts`:
  - **Native:** `Keyboard` events give the height, and `Sheet`'s host reports its
    own height through `onLayout`. `nativeOverlap` subtracts whatever the host has
    already given up — Android's `adjustResize` shrinks it, and padding that too
    would lift the sheet twice and leave a keyboard-sized gap under it.
  - **Web:** a soft keyboard does not change `innerHeight` — only
    `visualViewport` shrinks — so `keyboardOverlap` reads the difference.
  **The card is lifted, not padded from the inside, and its height is capped.**
  `marginBottom: keyboard` puts the sheet's own bottom edge on the keyboard's top
  edge, and `maxHeight` drops from 86% to `hostHeight - keyboard - 8`. Padding the
  inside instead left the card running on underneath the keyboard while its 86%
  cap stayed taller than the space left, so the form's **Save row** — the thing
  the user opened the keyboard to reach — sat under it: the budget editor's Save
  measured 798 with a 300px keyboard up. Lifted and capped, the same card ends at
  600 and Save reads 498.
  Lifting the sheet is only half of it: the focused field still has to be scrolled
  into the part left visible. `useRevealFocusedField` does that with
  `scrollDelta`, and it is installed **once in `App.tsx`**, not in a sheet — a
  field can be under the keyboard on any screen (Settings' API-key field is
  thousands of pixels down), and a sheet is merely where it is most likely. It
  listens to both `focusin` and the viewport resize, because a field tapped
  before the keyboard animates in fires only the second, and a field tapped after
  it fires only the first.
  **A desktop browser reports no keyboard at all**, so none of this is visible
  there: to test it, stub `window.visualViewport` in `addInitScript` (height,
  `offsetTop`, `addEventListener`) and fire its `resize` listeners with a shrunken
  height. Measured that way, a 300px keyboard moved the budget editor's amount
  field from 690 to 399, the add sheet's last field from 782 to 584, and a
  Settings field parked at 4253 to 584 — all clear of the 600 line.
  **There is one sheet shell.** `AddSheet` used to carry its own copy of the
  scrim/grab/scroll chrome, which is how it would have missed this; it now renders
  `Sheet` with a `header` (its three mode chips) instead. A second modal is a
  second set of bugs.

- **A date is picked on the wheel, never typed.** `DateField` (`ui/forms.tsx`)
  opens three snapped columns under one centre band, and it is the only date
  input the app has. Four fields still asked for `YYYY-MM-DD` by hand — a
  transaction, a transfer, a trade and a planned payment's next due date — and
  were converted; `tests/dateFields.test.mjs` fails on a new
  `placeholder="YYYY-MM-DD"` and on any `Field` labelled a date that does not
  render a `DateField`. **A forward-looking date must pass `maxYear`** (next due
  +30, a maturity +30, a goal +30): the wheel's year column stops at this year
  when it is not given one, so a future date would be unreachable rather than
  merely awkward. A transaction, transfer or trade passes +1, so a post-dated
  entry is still possible.

- **A drag on a phone goes through the native gesture system, and nothing else
  has worked.** Three mechanisms were tried in turn and each one worked in the
  browser while doing nothing on the device: a `PanResponder`, then raw pointer
  events (`onPointerDown`/`Move`/`Up`), then — this one ships —
  `react-native-gesture-handler`'s `Gesture.Pan()` inside a `GestureDetector`,
  with `runOnJS(true)` and a `GestureHandlerRootView` at the root of the app
  **and** inside the sheet's own `Modal` (a modal is a separate native view
  hierarchy; a detector in it with no root view above it receives nothing).
  `index.js` also imports `react-native-gesture-handler` as its very first line.
  So: **the wheel and the sheet are both RNGH pans, and neither may go back to
  a responder or to pointer props.** `tests/gesture.test.mjs` and
  `tests/wheel.test.mjs` fail if they do.
  The lesson underneath is worth more than the API: a browser test proves the
  *arithmetic*, never the *delivery*. Both failures looked like a broken wheel
  and were a gesture that never arrived. The **Touch test** box that used to sit
  in Settings › DIAGNOSTICS — an RNGH pan that counted what the phone delivered —
  served its purpose and has been removed at the product owner's request; if a
  gesture ever "does nothing" again, the diagnosis starts from the fact that
  RNGH delivery is the suspect, not the arithmetic.
- **A sheet drags by its header, and its body scrolls.** The header pan is the
  dismiss affordance whatever the form's scroll position, and the body keeps its
  own scroll — a drag that started on the form fought the form's scrolling,
  which is what left the wheel unturnable inside the sheet. There is no shared
  rule to consult any more: the header always claims, because it has nothing
  else to do with the gesture.
- **A `Pressable` must never wrap a sheet's `ScrollView`.** Both sheet shells
  used to nest the form inside two of them: the backdrop, and a second whose only
  job was `stopPropagation`. On Android a touchable ancestor captures the touch,
  so the form's `ScrollView` does not scroll — the finger drags, nothing moves,
  and only some gestures get through, reported as "it wasn't scrolling, but after
  several attempts it worked". The browser cannot show it (react-native-web
  dispatches DOM events, not native responders). Both shells now render
  `<View style={s.host}>` with the backdrop as an absolutely-positioned **sibling**
  drawn behind the sheet, so the sheet is inside no touchable at all; a tap on
  the backdrop still closes it and the sheet no longer needs `stopPropagation`.
  `tests/sheetScroll.test.mjs` pins the structure, because no renderer here can
  feel the difference.
- **A sheet's last button sits above the system navigation bar.** Android draws
  its gesture/3-button bar over the bottom of the window, and a sheet's frame is
  the whole window — so the bottom of every sheet (Save, Got it, Done) rendered
  *under* the bar and was unreachable, which is what "the button is too low, I
  have to swipe the sheet up to reach it" was. `Sheet` now adds
  `useSafeAreaInsets().bottom` to its bottom padding, the same figure
  `TabBar`/`FAB` already add. `tests/keyboard.test.mjs` pins it: a constant plus
  the inset, and nothing else joining them.
- **The phone's Back button walks the app's history.** `Root` binds
  `BackHandler` on Android: the top of the stack first (a sheet is a route, so
  it covers those), then the Wallets tab, and only from there does Back leave
  the app. Without it Back closed the app from anywhere — reported as "it just
  exits", which reads as a crash.
- **The system notification is in addition to the sheet, not instead of it.**
  `ui/notify.native.ts` (resolved by Metro on a device) raises each due notice
  with `expo-notifications` and remembers what the OS was told in its own set,
  `allfold.notified.system` — *not* the acknowledgement set `allfold.notified`
  the web copy writes. That is what keeps the in-app sheet listing the reminder
  until the user taps Got it, while the notification has already arrived; the
  web copy records what it showed and stays quiet because the OS notification is
  the only channel there. `expo-notifications` is imported lazily on first use,
  never at module load, so a module that will not initialise costs the system
  notification and nothing else. The config plugin is in `app.json`; Android
  needs it for the channel and the POST_NOTIFICATIONS permission.
- **A reminder with a date is scheduled with the OS, so it arrives with the app
  shut.** `logic/notify.ts#scheduledFor` produces the *future* half of the same
  rules — a planned payment at `due − lead`, a term's maturity, a dividend's
  ex-date — and `syncScheduled` (`ui/notify.native.ts`) hands them to
  `expo-notifications` as date triggers. It replaces the queue rather than adding
  to it, because a payment's date and the lead time both move; the plan's
  signature is remembered in `allfold.notified.scheduled.sig`, so a ledger edit
  that changes no reminder costs nothing. This is what makes a reminder a
  reminder: `noticesFor` can only speak while the app is open, so without
  scheduling "1 day before" meant "the next time you happen to open it". The
  **web copy is a no-op** — a browser has no scheduler without a server — and
  Settings says so in its own words per platform.
  The two halves must not overlap: `scheduledFor` skips anything whose time has
  passed, so a reminder is either scheduled ahead or observed now, never both.
  Exact-alarm permission is **not** required: expo-notifications checks
  `canScheduleExactAlarms()` and falls back to `setAndAllowWhileIdle`, which can
  be minutes late on Android 12+ and is the right trade for a reminder (declaring
  `SCHEDULE_EXACT_ALARM` invites Play review and buys nothing here).
- **The app must ask Android for notifications, or they are blocked for ever.**
  Android 13+ treats notifications as a runtime permission, and an app that has
  never asked shows as "not allowed" in the system app screen — which is exactly
  what Jeremy reported ("in the app manager it shows notification to this app is
  blocked"), and it was true: the switches default to on, and the only call to
  `requestPermissionsAsync` sat in their `onChange`, so no code path ever asked.
  Two rules now: **ask once on the first run that has a ledger** (guarded by
  `allfold.notifyAsked`, so it is one prompt and not one per launch), and
  **re-read the permission on mount and on returning to the foreground**
  (`refreshPermission`), because the user can change it in Android's own settings
  while the app is in the background — the first read happens before anyone was
  asked, and nothing else would ever correct it. Once Android has recorded a
  refusal, `requestPermissionsAsync` no longer shows a dialog, so the Settings
  row offers **Open notification settings** (`Linking.openSettings()`) instead;
  a "blocked" message with no way out is the dead end this replaces.
- **Turning the phone back over while the flip sheet is up shows the figures
  again — and the sheet says so.** One sensor subscription reports both
  directions (`watchFlip` in `ui/flip.ts` / `.native.ts`), each firing only on a
  change, and `flipNotice` is a mode (`'hidden' | 'shown'`) rather than a flag.
  Only while the sheet is up: once it is dismissed, face up is just the phone in
  your hand and the eye in the bar is the deliberate way back. A sheet that kept
  saying "figures hidden" while they were on screen would be the screen
  contradicting itself.
- **The tab-bar lab is gone.** `ui/TabBarLab.tsx` and its Settings link were
  deleted once a variant was chosen; do not reintroduce a `?lab=tabbar` route.
- **A highlight pinned over a scroller must live outside it.** The Insight strip's
  chip sits at the bar's centre and the titles flow past it, so its *screen*
  position is the same at every scroll offset — `floatIndex(x) * SPACING - x` is a
  constant. It used to compute that cancellation into an `Animated` value inside
  the scrolling row, which was correct arithmetic and still flashed: the strip
  rebases by a whole copy when it drifts far enough, and the scroll correction and
  the `Animated` flush land in different frames, so the chip rendered a copy
  (~580px) from the bar for one frame. Pinning it in the wrapper, outside the
  `ScrollView`, leaves nothing to keep in step. The general rule: if an element
  must look stationary while its neighbours scroll, do not scroll it and
  counter-move it.
- **The strip's three copies must be one band, not three.** `place`, the `follow`
  listener and `onScroll` each computed their own rest offset, and two of them
  rested in copy 0 while the bold style is keyed to `copy === 1`. After a
  Summary → Balance wrap the bold title was drawn 576px off-screen and the title
  under the chip stayed grey — a permanent bug in the same gesture as the flash.
  The band is one copy wide and starts where `Math.round` still lands the centre
  in the middle copy; a wider band leaves a stretch where `Math.round` tips into
  the last copy and *no* title is highlighted.
- **The ring arithmetic is in `logic/stripBand.ts`, not in the screen — test it
  there.** It broke twice (a wrap resting in the wrong copy, a band wide enough
  that rounding escaped the middle copy) and both times it was found in a browser.
  The source-scan test that was here could only assert one helper called another,
  so it passed through both bugs: a rounding error is invisible to a regex. The
  module is pure (`rebase`, `restAt`, `centreIndex`, `pageOf`, `isInRestCopy`) and
  `tests/stripBand.test.mjs` sweeps the whole band rather than sampling it.
- **`rebase` is a modulo, not a one-copy comparison.** A fling moves the row
  further than a copy between two scroll events; folding by one copy left the row
  outside the band, where nothing is in the rest copy and no title goes bold. The
  modulo also makes folding idempotent, which `onScroll` depends on because it
  folds on every event.
- **The chip is sized from the title's ink, not from its cell.** Cells are a fixed
  `SPACING` because travel arithmetic needs them to be, but the titles are
  per-word and their ink varies by a third — measured in the app's own face at
  15px, `Assets` inks 44.4px and `Summary` 66.5px. A chip the width of the cell is
  therefore 19.8px clear of one title's letters and 8.8px of another's, which reads
  as the highlight not fitting the title. `chipWidthFor(ink)` in `logic/stripBand.ts`
  adds a fixed `CHIP_PAD` and clamps to `CHIP_MIN`/`CHIP_MAX`; the screen measures
  each title once and passes the ink in. Verified in the browser: every title now
  clears its chip by 10.3–10.7px, ink centred to 0.0px.
- **The chip is measured in the bold face, off-screen, once.** Measuring the
  visible labels would measure the five grey ones in `Satoshi_500Medium` and the
  active one in `Satoshi_700Bold`, so the chip would **resize as the strip turned**
  — the chip is one width per title. A hidden `opacity: 0` row of bold titles is
  laid out (invisible but measurable) and `aria-hidden` keeps it out of the a11y
  tree so the titles are not announced twice. **Use `aria-hidden`, not
  `accessibilityElementsHidden`** — the latter is native-only and
  react-native-web drops it silently, so the layer stayed readable on the web
  build while the code looked correct. `display: none` cannot be the hiding: an
  unlaid-out node measures zero. Never re-measure on change: the `SPACING` note
  below explains why a title whose width changes mid-gesture stalls the highlight
  for a frame.
- **`CHIP_PAD` is 10.5, not a rounder number, and the test says why.** It is the
  largest pad at which all six titles fit under `CHIP_MAX` with none capped. At 11
  the three longest titles hit the cap and their clearance drops to 10.8px, which
  puts the unevenness back by the back door. `tests/stripBand.test.mjs` asserts
  uniformity against the measured inks, so a pad that clips one title fails.
- **The strip's labels are centre-aligned in their cells** (`textAlign: 'center'`).
  The chip is pinned to the bar's centre, so the ink has to be centred in its cell
  or a short title sits visibly left of its chip — left-aligned text in a fixed
  cell is what made "Assets" look off-centre inside an 84px pill.

### Flip to hide, and reminders

- **Flip to hide is real now, and the flip explains itself.** Turning the phone
  face down blurs every figure. The rule is `logic/flip.ts` (`isFaceDown` at
  `FACE_DOWN_Z` −0.7g, `faceDownSustained` over three readings — one reading is
  the phone being picked up), the sensor is a platform seam: `ui/flip.ts` reads
  `DeviceMotionEvent` on the web and divides its metres-per-second-squared into
  g, `ui/flip.native.ts` subscribes to `expo-sensors`' `Accelerometer`.
  **`expo-sensors` is imported lazily and only while the setting is on**, so a
  build whose sensor module cannot load still opens for everyone who has not
  asked for it — the lesson of the background task that killed start-up.
- **Turning the phone back over brings the figures back — always.** The flip
  that hid them is the flip that shows them, whether or not the explanation is
  still up. This replaced the earlier rule that a face-up only restored while
  the sheet was up: the sheet is read *after* the phone is picked up, so in
  practice the first face-up dismissed it and every later flip left the figures
  covered with nothing to say why. `hiddenByFlipRef` is what keeps the two
  causes apart — a hide the user made themselves (`toggleHidden`, *Show my
  figures*, *Keep them hidden*) clears it, so turning the phone over leaves that
  hide alone. Sampling is 100 ms with three agreeing readings (300 ms), not
  200 ms, because the fold-in delay is the whole of what the user feels. The
  sheet (`ui/FlipSheet.tsx`) only opens for a flip that actually hid something,
  and it has **one state**: face-up shows the figures *and* closes it. It used
  to switch to a "showing again" panel, which covered — and dimmed — the very
  figures it was announcing, so a working reveal read as a failure.
- **A phone has no system notification, so the reminder sheet is where a notice
  is seen.** `logic/notify.ts` still decides what is due; `AppState` now keeps
  the unacknowledged ones in `notices` and `ui/NoticeSheet.tsx` lists them, over
  every screen, on both platforms. The web keeps the browser `Notification` as
  well — one list feeds both, so they cannot disagree — and acknowledging writes
  the same `allfold.notified` keys, so a reminder dismissed in the sheet is not
  raised again. Only one of the two sheets shows at a time, and the flip wins:
  it is the one the user just caused.
- **The demo already raises notices on a first run.** Its Food & Dining budget
  is at 98% (amber) and Subscriptions is over its limit (red), and a demo term
  matures against a real date, so a fresh install has something in the sheet
  without anyone having to make it happen.

### Tap targets

- **A 44pt target does not have to be a 44pt pill — but it must be 44pt.** The
  app's text links measured **17px** tall (`+ Add`, `+ New`, `Manage`, `Add`,
  `Pause`/`Resume`, the pause-history link), the Invest range chips **29px** and
  the Insight strip items **33px**. The fix is `paddingVertical` raised and
  cancelled by the same negative `marginVertical`, so the ink does not move and
  the target grows to 43-45px. One place per pattern: `sheadAction` and
  `chip`/`chipCompact` (`ui/components.tsx`), `pauseTap` (`BudgetsScreen`),
  `rangeChip` (`InvestScreen`), `stripItem` (`InsightsScreen`).
- **`hitSlop` is not the fix, and on the web it is not even a fix.** It is the
  native idiom and works on a device, but react-native-web has no `hitSlop`
  implementation at all — probed, a point 12px above a 17px link did not hit it —
  and the web build is a shipped surface. Padding plus a cancelling negative
  margin works on both. `tests/tapTargets.test.mjs` asserts the pair on each named
  style; that the pill still *renders* at its old height is a browser measurement
  (chip 31/29, strip 33, targets 43-45), because source cannot prove a rendered
  size.
- **The type floor is 12, and it had slipped.** `owedLabel` and `settledHead` on
  Budgets were hand-rolled at 11px, under the ramp's own documented floor. If you
  need "the smallest text there is", that is `type.tiny` (12) — not a literal.

### Onboarding

- **Onboarding is two questions, not a wizard.** The two *currency* questions
  are one question — "which currencies do you keep?" — so they share a single
  grid: the first tap claims the primary (badged "Primary"), every tap after that
  toggles another ledger. Splitting them across pages made the user pick a
  currency, tap through, and then scan the same 166 tiles again to say "and also
  these". The second question is a different subject, so it is a second screen:
  **where is your money now** — import a bank file, tell it myself, look around
  with the sample, or skip. Everything after that is a *consequence* of the
  answer, not another question. (An earlier rule here said "one screen, not
  three"; that rule was about the currency grid, and it still holds for the
  grid. It was read too broadly, and the flow is now one screen plus one
  question. Design: `docs/superpowers/specs/2026-11-29-onboarding-design.md`.)
- **Setup ends with the user's own money, or says why it does not.** "Import"
  closes setup and opens the **existing** Import screen — there is no second
  importer. "Tell it myself" creates a wallet and an account together, from a
  template, in the primary currency. "Look around" is the sample seed, moved
  from the old tick. "Skip" lands on today's empty-ledger card.
  `logic/firstRun.ts` is the one place that says which landing each answer
  produces, so the screen cannot invent a fifth.
- **The first entry is the tour.** On a ledger with an account and no
  transactions, Wallets carries one card that opens the add sheet with an
  example filled in (`{ name: 'add', id: 'first' }`): editable, dismissible, and
  nothing written unless Save is pressed. The evidence on tours is that reading
  one teaches nothing; doing one does (`uxpickle`), and YNAB's onboarding course
  is the standing example of the failure. So there is no carousel, no coach-mark
  chain, and no wizard.
- **The first tap cannot be un-done.** A primary is required — every figure is
  shown in something and the Wallets hero leads with it — so re-tapping the primary
  is a no-op rather than a way to end up with none. Changing it is a Settings job.
- **"Shorten large amounts" sits above the currency grid.** Below it, on 166 tiles,
  it sat ~6 screens down and was effectively never asked.
- **The currency page is a wall; the question after it is not.** There is no
  back button and no skip *on the currency page*, because there is no state
  behind it to go back to. Step 2 and step 3 do have both — there is something
  behind them now — and "Skip for now" is a real answer that lands on the empty
  ledger. Setup cannot be reached again once done: currency and the switch both
  live on Settings.
- **Setup writes through `landingFor`, never through the screen.** The screen
  collects the answer and calls `completeOnboarding(primary, others, choice,
  wallet?)`; `logic/firstRun.ts` says what that writes, and the store carries it
  out. A screen that decided for itself would be a second rule, and the two would
  drift the first time a fifth answer appeared.
- **The wallet answer creates the wallet and its account in one mutation**
  (`addWalletWithAccount`). Two calls can be abandoned between them, and a wallet
  with no account reads "No accounts yet" — the dead end the answer exists to
  avoid. The account name is typed on step 3 and falls back to the template's
  name; the balance is never asked for, because the import or the first entries
  fill it.
- **The landing is a request, not a navigation.** "Import" sets `pendingPush`
  on the store and `Root` pushes the importer once, clearing the request as it
  does. A push performed inside `completeOnboarding` would fight the render that
  is still showing setup, and a request left standing would reopen the importer
  on the next reload.
- **The wallet answer builds on the emptied ledger, not the render-time one.**
  `apply` closes over the data of the render that called it, so using it here
  wrote the wallet onto the *previous* dataset — on a fresh install that is the
  seed, which then came back with a wallet on top. `applySave(kv, base, …)` with
  `base` being the ledger setup just decided on is the fix; a unit test cannot
  see this, a browser can.
- **`completeOnboarding` replaces the active currencies.** It sets the active
  list to exactly what was chosen (primary first), via `chosenCurrencies()` in
  `logic/finance.ts`, rather than adding to the demo defaults. **Always** — not
  only when more than one was picked. The bug this fixed: choosing only GBP left
  `DEFAULT_ACTIVE` (GBP/USD/EUR/NGN/JPY) on screen, so a first run opened on four
  empty ledgers the user never asked for. `chosenCurrencies` is unit-tested; the
  `completeOnboarding` call is the thin part.
- **Theme is deliberately not asked.** Onboarding asks only what it must, so no
  theme step exists — the app opens on whatever `ThemeProvider`'s `DEFAULT_THEME` says
  (`'system'`, so it follows the device) and Settings switches it. "Not asked" is
  the invariant; what the unasked default *is* lives in `ThemeProvider`
  (`DEFAULT_THEME`), not in onboarding.

### The hero fails WCAG AA, and the fill is why (measured, open)

White on the hero's brand blue `#2f6bff` measures **4.50** — AA exactly, which
rounds to a fail — and the hero's own green and red figures measure **3.27** and
**3.10** at 15px. On that fill no green or red can reach 4.5, because nothing
lighter than white exists; the theme comment already records the trade as
deliberate ("keeping the hues legible rather than AA-exact"), so it is a decision
to take, not a bug to fix quietly. Measured options, each a one-line change to the
`hero` token: `#1f4fd8` (the existing light accent) gives white 6.63, green 4.81,
red 4.57 — **0 walker failures**; `#2350bf` gives 7.07 / 5.13 / 4.88. The brand
blue stays the accent either way; only the hero surface moves a step deeper. Full
audit: `docs/reviews/ios-hig-2026-11-29.md`.

### Categories and icons

- **Categories nest to any depth; the picker is one field, not two.** A category
  may have children, and those children may have children. The form can no longer
  be a "Category + Subcategory" pair, because a pair only reaches two levels: the
  whole tree is offered in a single `ListPicker`, parents before their children,
  children indented by `depth`, and each row's `hint` is its parent path
  (`Investments › Dividends`). `CategoryField` (`ui/forms.tsx`) builds it from
  `flattenCategories` (`data/categories.ts`), which walks the tree depth-first and
  falls back to listing anything unreachable (an orphan or a hand-edited cycle) at
  the top rather than dropping it. The stored value is still one `cat` string —
  whatever depth the user picks — so nothing downstream changes.
- **"Add category" makes a main category; to make a subcategory you tap the
  category first and add it there.** `CategoryEditor` lives in
  `app/src/screens/CategoryEditor.tsx`. Add = Name/Icon/Colour, no Parent field.
  Edit = the same sheet plus a **Subcategories** section — now on *every* existing
  category, not only top-level ones, since a child can hold children of its own.
  Add subcategory (`new:<parentId>` route) fixes the parent and names it in the
  subtitle. The Categories list is tap-through only — no inline delete; deleting
  happens on the sheet behind its own confirm step. The list's "N subcategories"
  count is the whole subtree (`descendantIds`), not just the first level.
- **A category can move anywhere except under its own subtree.** `updateCategory`
  bars a destination inside the category's own descendants (`descendantIds`), which
  would make a loop; otherwise a category — children and all — may be re-parented
  freely. There is no longer a "one level deep" refusal.
- **Duplicate names are refused among siblings.** `addCategory`/`updateCategory`
  reject a name that already exists under the same parent (case- and
  space-insensitive, via `sameName`). Two "Coffee" under *different* parents is
  allowed — a real distinction. Renaming or moving is checked against the
  *destination* siblings, and a category is excluded from clashing with itself. The
  message names the parent when there is one:
  `"Coffee" already exists under Food & Dining.`
- **A long list is a dropdown, not a chip row.** `ListPicker`
  (`src/ui/forms.tsx`) is the one dropdown: a trigger showing the current choice,
  opening an in-place panel with a search box over the list. It is the general
  answer for **any field whose options can grow** — account type, wallet, currency
  (via `currencyOptions` / `currencyChoiceOptions`), account, category, and the
  investment search results and position pickers. `Choice` still exists and is
  still correct for a **short fixed** choice — the two-to-three-way
  Expense/Income/Transfer, Buy/Sell, Everyday/Investments, Performance/Allocation
  rows — where chips read as a toggle and a dropdown would hide both options. The
  test is not "is it a chip row" but "does the list stay short and fixed": if it
  grows with the user's data or runs past a handful, make it a `ListPicker`. Two
  currency helpers keep the rows identical wherever a currency is picked:
  `currencyOptions()` for every ISO code, `currencyChoiceOptions(codes)` for the
  user's short list.
- **Icons are a dropdown, not a chip row.** `IconPicker` (`src/ui/forms.tsx`)
  expands **in place** — the sheet is already a modal, and a modal-on-modal is
  fiddly on a phone — with a search box, one tab per group (the first being
  **Suggested**), the group's grid, and a free-text box for any emoji not in the
  set. The catalogue is `src/data/icons.ts`: `ICON_GROUPS` (13 groups, ~180 icons),
  `ICON_WORDS` (the words each emoji means — an emoji carries no text, so without
  this "coffee" would find nothing), `searchIcons`, `ALL_ICONS`. An icon **may sit
  in two tabs on purpose** (📈 is in Work *and* Invest); a search still shows it
  once because `ALL_ICONS` is a `Set`. Icons are tintable text glyphs, not files —
  no bundle cost, no download.

### Charts

- **The chart geometry is pure, in `logic/chartPath.ts`.** `smoothPath` (the
  curve), `pathLength` (the dash the draw-on hides behind) and `directionRuns`
  (the stretches a line is coloured by) are all tested in
  `tests/chartPath.test.mjs`; a chart component only places the result. A curve
  through the readings, not straight segments between them: a straight segment
  says the value travelled in a line between two observations, which it did not.
- **The cash-flow trend has five styles, chosen from a dropdown on the card.**
  `Curve` (one line for what was kept, income less expense), `Areas` (both sides
  as soft bands), `Bars` (side by side, rounded, gradient), `Lines` (the two as
  thin rules with end dots) and `Stacked` (one column per month). The dropdown is
  a `ListPicker`, because the list can grow and a chip row cannot hold five.
- **`Curve` carries a comparison series, drawn dashed behind it.** The
  comparison is the same number of months immediately *before* the window — one
  `today` shifted back — so the two are the same length and the note under the
  chart can say exactly what the dashed line is. It is not a projection and must
  never be labelled as one.
- **Each trend style is its own component.** They call the reveal hook a
  different number of times, and one component switching between them changes its
  hook count between renders — which React refuses with error #300 and the
  `ErrorBoundary` catches as a black card. `TrendChart` computes the geometry and
  dispatches; `CurveTrend`, `AreasTrend`, `LinesTrend` and `BarTrend` draw.
- **The reveal is a draw-on, and the browser fades instead.** `useReveal` dashes
  a line at its own length and runs the dash offset to zero, so a device sees it
  drawn left to right. The browser does not drive an SVG dash offset through
  `Animated` reliably, and a line whose dash never lifts is an invisible line, so
  there the chart fades and rises. Both are dropped under reduced motion, and the
  chart is then simply there.
- **The portfolio value line is coloured by direction: green rising, red
  falling.** `directionRuns` splits the series where it turns, and each run is
  drawn in the theme's gain or loss colour, so a portfolio that is up overall but
  has just dropped shows the drop. The fill under it is one gradient in the
  overall direction, and the money put in is a faint solid rule — a *dashed* cost
  line was tried and reads as a glitch where the two coincide.
- **A gradient id must be unique per chart instance.** SVG ids are
  document-global, so two charts on one screen would otherwise share the first
  one's fill — green where the second is falling. `React.useId()` per component.

### Prices come from Yahoo first, through the app's own proxy

**Yahoo Finance is the primary price feed; Twelve Data is the backup.** Yahoo is
the exchange's own last trade and covers **NASDAQ, the LSE and XETR** — the three
venues the product owner asked for — but it sends **no CORS header**, so a browser
cannot read it. `app/workers/yahoo-quotes/` is the fix: a **Cloudflare Worker**
(free tier, 100,000 requests/day) that fetches Yahoo's chart JSON per symbol, hands
the bodies back untouched with `access-control-allow-origin`, and caches the answer
for 60s.

**The address is a build constant, not a setting.** `DEFAULT_MARKET_PROXY` in
`logic/quotes.ts` is the deployed worker, and the app talks to it out of the box.
Do not put a field for it back in Settings: price tracking is always on, so the app
has to *arrive* able to price, and asking the owner to deploy a worker and paste a
URL into a settings screen is the opposite of that — it was asked for twice, and
the second time the paste carried a typo (`/heath`). Anything a user *does* paste
goes through `normaliseProxy`, which keeps only scheme and host, because the app
appends `?symbols=` and `/logo` itself. A different deployment changes the constant
in one place; `tests/marketProxy.test.mjs` fails if Settings grows the field back.

- **There are three venues and one spelling each: `NASDAQ`, `LSE`, `XETR`.** The
  provider writes `XETRA`, Yahoo writes `GER`, Nasdaq's market tiers come back as
  `NMS`/`NGM`/`NCM` — all of those are translated in `logic/exchanges.ts`
  (`venueOf`, `venueLabel`) and nowhere else. `parseSearchResponse` **drops** a
  result whose venue is not one of the three (a NYSE or Tokyo listing is not
  offered: the app cannot be relied on to quote it, and a row that cannot be
  priced is worse than no row), and the search box says so under the field. The
  catalogue in `data/demo.ts` carries only the three. Two consequences worth
  keeping:
  - **`yahooSymbol`'s suffix map stays wide on purpose.** A holding recorded
    before the list was cut may say `XETRA`, `AMS` or `NYSE`, and it must keep
    pricing; the three are what a *new* holding can carry, not the only thing
    that can be read.
  - **A row shows `venueLabel`, not the stored string**, so an old holding reads
    `XETR` rather than `XETRA`, and a placeholder like `By hand` reads as no
    venue at all.
- **The worker's own address answers like `/health`.** Opening it in a browser is
  how a deploy gets checked, and `{"error":"symbols is required"}` there reads as
  a broken deploy — it was reported as one. The root now returns `ok: true` with
  a `usage` block naming the three routes; only a request that *asks* for
  something malformed is a 400.
- **The worker's entry is `src/worker.js`, not `src/index.js`.** The repo already
  has an app entry of that name (`app/index.js`, which imports `react-native`,
  `expo` and `react`), and pasting *that* into the Cloudflare dashboard produces
  `Cannot find module 'react'` / `'expo'` / `'react-native'` in its editor — the
  file is simply the wrong one, not a broken build. Renamed so the two cannot be
  confused; `tests/worker.test.mjs` pins `wrangler.toml`'s `main` to it.
- **The worker parses nothing.** One parser lives in `logic/yahooQuotes.ts`
  (`parseYahooChart`, tested against payloads captured from all three venues) and
  the worker returns Yahoo's own body. A second parser would be a second thing to
  keep right — including the pence rule below.
- **London quotes in pence.** Yahoo answers `VOD.L` with `currency: "GBp"` and
  `regularMarketPrice: 108.45` — 108.45 *pence*. Read as pounds, every LSE holding
  is worth a hundred times too much. `yahooCurrency` divides a lowercase-tailed
  code by 100 and reports the major (`GBp → GBP`, `ZAc → ZAR`, `ILA → ILS`), and
  the division is rounded to six places because `578.8 / 100` is
  `5.788000000000001` and that noise travels into every converted total.
- **A ticker is not an instrument, so the exchange decides the suffix.**
  `yahooSymbol('VOD', 'LSE')` is `VOD.L`, `('SAP','XETR')` is `SAP.DE`, and a
  NASDAQ or NYSE ticker is bare. `Holding.exchange` is what makes this possible,
  which is why the quote key now includes it: the same ticker on another venue is
  another instrument and must re-fetch. A venue with no suffix in the map is left
  bare rather than guessed — a wrong suffix prices a different company, and the
  live check showed exactly that: bare `BP` answers the **NYSE** line in USD,
  `BP.L` the LSE line in pence.
- **The fallback is per symbol, not per batch.** `fetchMarketQuotes`
  (`logic/quotes.ts`) tries Yahoo for the portfolio, then asks Twelve Data only for
  what came back unpriced — a symbol Yahoo does not know, or the proxy being down.
  One ticker failing must not cost the other twelve their quote. `Quotes.source`
  reads `yahoo`, `twelvedata` or `yahoo+twelvedata`, and Settings shows it.
- **The user picks the feed, in Settings, and the choice is enforced.** `Prices
  from` offers **Both** (the default: Yahoo first, Twelve Data for whatever it
  cannot price), **Yahoo** and **Twelve Data**. `MarketFeed` is the type and
  `fetchMarketQuotes` honours it in both directions — `yahoo` never calls the
  backup even for a ticker it cannot price, and `twelvedata` never touches the
  proxy even when one is configured. `feedConfigured` decides whether the app has
  a usable feed at all, so a pinned feed with its own field blank reads "No feed
  yet" instead of fetching into a refusal.
- **Dividends still need the key.** Yahoo's chart body carries no dividend
  calendar, so `dividendsEnabled` is the key alone even when the proxy prices
  everything.
- **A row shows the company's logo, not only its initials.** `logic/logos.ts`
  builds the URL from the **same ticker the price uses** (`yahooSymbol`), so a
  row's logo and its quote can never be different companies — `BP` → `BP.L` →
  the London mark. Two hosts, one function: the worker's `/logo?symbol=` when the
  user has deployed one, and Financial Modeling Prep's keyless image endpoint
  (`image-stock/{ticker}.png`, CORS `*`, and it answers the LSE and XETR
  suffixes) when they have not. Through the worker is the better path for privacy
  — one host sees the portfolio — but a logo is decoration, so it must never be a
  prerequisite for prices.
  - **The monogram stays until the image actually loads, then goes.** Drawn
    underneath, a transparent logo laid over its own initials read as a smear
    (Vanguard's wordmark over "Vangu"). `onLoad` hides it; `onError` keeps it and
    stops retrying, so a fund with no logo is a tidy monogram rather than a hole.
  - The worker's `/logo` route caches for a week and answers **404** for a symbol
    the host does not know, which is the app's cue to keep the monogram.
- **Known limit, unchanged:** `Quotes.bySymbol` is keyed by ticker, so a portfolio
  holding both `BP` listings resolves to one of them. The request asks for both.

Verified live (2026-12-02) end to end — worker → Yahoo → parser → app — with the
demo ledger and a local worker: `12 of 16 holdings priced live · yahoo`, NASDAQ in
USD (`AAPL 351.24`), the LSE in GBP from pence (`BP 5.788`, `HSBA 13.026`,
`VOD 1.0835`, `VUSA 107.878`, `VWRL 136.87`), XETR in EUR (`SAP 187.98`), and no
console errors. `tests/yahooQuotes.test.mjs` pins all of it.

### Investments and market data (Phase 7–8)

Jeremy's answers, 2026-11-06, to the four open questions:

1. **Provider:** the free/fast one with the shortest delay, accepting that a
   swappable adapter can be replaced later if it disappoints.
2. **Search:** full symbol lookup, not a fixed list.
3. **Pie:** a *stock* allocation pie — **revised 2026-11-08**. The original
   answer was "stocks *and* ETFs together"; Jeremy narrowed it to **stocks only**.
   A pie is a stock mix; ETFs, funds, money market and crypto are other
   investments and sit in the wallet *beside* the pie. Holdings may still sit in
   different currencies inside it.
4. **Approach:** start with the established REST option; change it only if the data
   is not good enough.

Consequences built to:

- **Broker portfolio APIs are not used.** Holdings are entered by hand; the app
  does not read from any broker, and no broker is referenced anywhere. A "pie" is
  an allocation the user builds, which is exactly what the allocation donut
  already is — no broker link is needed for the pie feature.
- **The Invest tab's allocation donut groups three ways.** By kind (instrument
  type), by holding (what you own), and by sector (the exposure view).
  A holding with no sector — a hand-entered instrument has no catalogue entry to
  take one from — lands in `UNCLASSIFIED_SECTOR` rather than being dropped, so
  every grouping's slices still sum to the portfolio value. All three live in
  `finance.ts` (`allocationByKind` / `allocationByHolding` / `allocationBySector`).
  This is the *whole portfolio* and covers every kind. It is not the pie: a pie
  (below) is one investment wallet's stocks and nothing else.
- **Performance and allocation share one card, switched by a toggle.** They are
  the two readings of the same portfolio — how it has done and what it is — and
  stacking them cost the holdings list half a screen for nothing. Do not split
  them back into two cards. The card carries **two switches at two levels**, on
  purpose: the Performance↔Allocation chips are the card's identity, so they sit
  in the header; Kind/Sector only mean anything inside Allocation and only redraw
  the donut, so they sit centred **over the donut**, not in the header where they
  would crowd the view switch and read as its peer.
- **The card's gain is labelled, and shown once.** It sits in the body under
  "GAIN SINCE YOU STARTED", which is the only place it appears. A bare
  `+£2,358.94` used to sit in the header beside the Allocation chip with nothing
  to say what it was, and it read as if it belonged to the chip; do not put an
  unlabelled figure back in that header. The header is the toggle and nothing
  else.
- **The performance card has a period, and the period trims the curve honestly.**
  A row of chips — 1D · 1W · 1M · 1Y · MAX — with a gear beside them for a custom
  count of days, weeks, months or years. `perfWindowStart` turns a chip (or the
  custom count, clamped to 1…10,000) into the window's first day, and
  `seriesWindow` trims the series to it **keeping the point immediately before the
  window as the window's own first point** — the series is step-wise, so that is
  where the line actually was on the day the window opened, and without it the
  curve would begin at the first trade inside the window and draw a gap the
  portfolio never had. `MAX` is the whole history and is the default, so nothing
  is hidden until the user asks. Both helpers are pure and tested in
  `tests/finance.test.mjs`.
- **On a device the curve is the feed's real daily closes; on the web it is the
  reconstructed one.** `logic/history.ts` (`parseChartHistory`,
  `historyValueSeries`) turns Yahoo's per-symbol chart body into a portfolio
  value per trading day, and `logic/historyFetch.ts` asks for a year of closes per
  holding — cached six hours under `allfold.quotes.history`, because a close is
  final once printed. **A window's shape needs its own
  granularity**: `1d/5m` for 1D, `5d/30m` for 1W, `1mo/1h` for 1M, `3mo/1h` for
  3M, and `1y/1d` for YTD, 1Y and MAX (a daily series holds two prints for a day,
  which draws as one straight line). Each is cached under its own key with its own
  TTL — five minutes, thirty, an hour, two hours, six — and a point keeps its
  **time**, not just its date, or the intraday bars collapse into a single dot.
  **The fine spans are fetched on demand**, one per window visited
  (`loadHistorySpan`), because all five at launch is sixty-five requests for a
  chart the user may never open past MAX. It runs on the phone only: Yahoo sends no CORS header, so a
  Three performance rules come with it, each measured rather than guessed: the
  series is built in **one pass** with a cursor per holding (scanning every series
  for every date is millions of string comparisons on a quarter of hourly bars),
  the requests run in a **pool of five** rather than one after another (thirteen
  sequential calls is several seconds of a chart that has not changed yet), and
  the drawn curve is **sampled to 140 points** with both ends kept. The tab
  screens in `Root.tsx` are `memo`ised so a tab tap does not drag four idle
  screens through a render, and `Sparkline` is `memo`ised so a parent render does
  not rebuild its path.
  browser cannot read it, and `AppState` skips the fetch on web rather than log
  thirteen failures a launch. Two rules make the line honest: a holding with no
  series is **flat at its own price** (a hand-entered fund has no market to quote
  it), a series that starts after the window is **back-filled from its first
  close** rather than reading as a cliff to zero, and a holding is priced at the
  **units held on that date** (`HistoryHolding.units`, built from the trades) —
  pricing today's position back through the window made a portfolio built by
  buying over a year read flat instead of climbing. Pence still divide by 100
  here — the same rule as the quote parser, or a London holding is a hundred
  times too big.
- **The performance curve is reconstructed, never invented.** The free feed
  returns a price *now*, never a series, so there is no price history to plot.
  `performanceSeries` in `finance.ts` rebuilds one from what the app did record:
  each trade's price at its date (a real observation), a fixed term's accrual, and
  today's price for the final point. Between two trades the last known price is
  held flat — honest, because the price moved but nothing recorded it. Each point
  carries `value` and `cost`, and the card plots the **value** (`pt.value`) over
  time with the **cost** as a faint solid rule beneath it, both on one shared
  scale, and **fills the band between them** — that band is the profit or loss,
  and it collapses to nothing where the two lines meet, so it never draws a stray
  mark. The two lines end on the hero's value and cost. A **gain** line
  (`value - cost`) was tried first and rejected: it starts at nothing, so a long
  run of contributions-without-growth sits flat at zero and the whole curve
  flattens against the final spike. Plotting the value pair instead shows both
  what was invested and what it became, and makes a two-year history actually read
  as two years. A **dashed** cost line was also tried and rejected: the two series
  coincide for most of the span, so the dashes showed only at the right edge,
  where they read as a glitch. `HoldingScreen` uses the same function on one
  holding, and draws it through the same component (`PortfolioCurve` in
  `ui/charts.tsx`) at the same height and colour, so the hero and a holding
  cannot become two different charts of the same thing. A holding with no trades
  has no history, so it says so rather than drawing a shape. Never reintroduce a
  hardcoded "indicative" curve.
- **Each window has its own series, and "all time" is not a year.** Every long
  window (YTD, 1Y, MAX) used to read the same year of daily closes, so MAX drew
  exactly the 1Y line and the chips after 3M looked broken. MAX now asks for
  `ALL_SPAN` (`range=max`, `interval=1wk`) into its own bag
  (`app.historyAll`, its own cache key, 12h) and is fetched when the chip is
  first tapped; YTD and 1Y keep the 1y daily bag. Weekly, because decades fit in
  a few hundred points and a phone-width chart cannot show more. Both chart
  screens read the same mapping — `tests/history.test.mjs` scans them, because a
  screen that forgets it silently falls back to the daily bag and the chip looks
  dead again.
- **A cached bag is applied even when it is stale, then refreshed.** A close is
  final once the exchange has printed it, so yesterday's bars are still true and
  the fetch only fills the days since. Ignoring a stale copy meant a chip tap
  that needed no new data waited on a dozen requests before the chart moved —
  reported as "it lags for a while" on the long windows.
- **A window opens on the last print at or before its boundary**, which is
  `seriesWindow`'s "keep the day before" rule. The comparison is a plain string
  one, and a close's own date carries a time (`2026-11-03T14:30`) while a
  boundary does not (`2026-11-03`) — so the boundary sorts *before* that day's
  print and the window correctly opens on the previous one. Do not "fix" that by
  stripping the time: it is what makes every window open on its own day.
- **The figure under a holding's hero follows the window.** It reads
  `windowGainOf` (the gain now minus the gain at the window's open — subtracting
  the *gain*, so a top-up is money put in rather than growth) and names its span
  with `perfWindowLabel`. "Today" is the quote's own day move and is hidden while
  today *is* the window, so the same figure is never printed twice. A hard-coded
  "all time" line was what made the card look frozen while the chips moved.
- **The app records what it saw, once a day — the only past a hand-entered
  holding has.** A quoted instrument has a feed, so its chart can be drawn from
  daily closes; a fund typed in by hand has nothing but its trades, which is why
  its chart was a straight diagonal and read as broken. `logic/snapshots.ts`
  writes each holding's value (and cost) once a day under
  `allfold.snapshots.v1`, keyed by holding id and **in the holding's own
  currency** — never a converted total, because a rate is not stored and baking
  today's rate into yesterday's figure would rewrite the past every time the
  market moved. `withSnapshot` returns the same array when nothing changed, so a
  re-render costs no write; re-opening later rewrites that day's row, because the
  day's *last* sighting is the truest one. The record is bounded
  (`SNAPSHOTS_MAX`, 900 days) and cleared by a wipe and by Clear all data.
  `recordedSeries` **unions** the recorded days with the curve rebuilt from
  trades — choosing between them would let two days of recording replace two
  years of history and shrink an all-time chart to a dot. Both chart screens use
  it as their last fallback, under the market series.
- **History goes through the quotes proxy, and the proxy needs redeploying.**
  Yahoo answers a phone with 429 often enough that `fetchHistory` failed for
  every symbol, and every chart fell back to the curve rebuilt from trades — a
  straight line for a position bought once, which is what "the ETF graph is
  flat" was. The worker now serves `/history?symbols=…&interval=…&range=…` in one
  request for the whole portfolio (cached 6h daily, 5 min intraday), and the app
  asks it first, falling back to Yahoo directly. **The answer carries
  `service: 'allfold-yahoo-history'` and the app refuses an answer without it** —
  an older worker answers that path with *prices*, and trusting the status code
  would parse one day of quotes as a year of closes. So: `npx wrangler deploy`
  from `app/workers/yahoo-quotes/` is part of shipping a history change.
- **Both chart screens choose their series with `pickCurve`.** The window's own
  bars, then the daily closes, then the curve rebuilt from trades — each
  windowed *before* it is judged, so a series with two hundred points overall
  that holds one inside a narrow window does not win and draw a dot. The holding
  page used `curveFor` on the unwindowed series, so it could show "no recorded
  history" while the portfolio beside it had a curve. One function, two callers.
- **The window chips never unmount.** They used to live inside the "this window
  has a curve" branch, so a window whose bars had not arrived unmounted the chips
  that had just been tapped — the control deleted itself under the finger, which
  reads as a tap that did nothing. The row is always drawn; only the chart above
  it is conditional.
- **A tap asks for nothing it already has.** The effect calls
  `loadHistorySpan(range)` only when that window's bag is empty, so a chip whose
  data is in hand is a state change and nothing else — no storage read, no
  refetch behind the highlight.
- **A holding's card shows one change line, not two.** The line names the window
  (`windowGainOf` + `perfWindowLabel`); the separate "today" line was removed
  because on every frame but 1D it sat under a window figure saying something the
  window did not. When the window holds a single point (no trades and no market
  series) the figure falls back to the lifetime gain and says "all time", rather
  than reporting 0.00% against a position that is plainly in profit.
- **A fund's subtitle is its symbol, or its name — never its type.** A fund is
  quoted but *named*, not tickered, so `holdingSubtitle` used to print "MUTUAL
  FUND · GBP" and one fund looked like another. It now shows the symbol the user
  gave (`HSBC-G · GBP`), or the name it was entered under when there is none. A
  term keeps its type: "273-day Fixed Deposit" is the product.
- **The holding curve is sampled to 140 points, like the portfolio's.** It drew
  every point: a year of daily closes is 250 path segments and an all-time
  weekly series several hundred, all rebuilt on each render.
- **The provider sits behind a seam**, like `logic/rates.ts`. Screens read a
  `Quote` the same way they read a `Rate`; the fetch and the fallback live in one
  module, so swapping providers touches one file. `Holding.price` stays the
  in-memory figure and stands in when a quote is missing, exactly as `Holding.avg`
  does for cost.
- **A holding already carries its own `currency`**, so a multi-currency pie needs
  no schema change: convert each slice to the display currency with the rates
  already in `data.rates`.
- **CORS is not the wall it looked like for Twelve Data.** `api.twelvedata.com`
  sends `access-control-allow-origin: *`, so the browser calls it directly and no
  proxy is needed (verified 2026-11-06, `curl -D -` on `/quote?symbol=AAPL`). Yahoo
  still has no CORS header, and that remains the case for FX. Keep the provider
  behind the seam so a swap to a CORS-less feed only means adding a proxy in one
  module.
- **Never say "live" unless it is.** Twelve Data's free tier is delayed; the UI
  must label freshness the way the FX line does. This is the documented expectation
  bug: Jeremy was told FX was real-time when it was daily.
- **One delay sentence, in `logic/quotes.ts`.** `DELAY_NOTE` ("Free feeds are
  delayed, not tick-by-tick.") is the single wording; Invest (full and partial),
  the holding sub-line and Settings all read it. A test asserts it says "delayed"
  and never "live"/"real-time". Do not retype the caveat in a screen — the three
  copies drifted and the holding screen ended up with none.
- **"Live" is a per-holding fact, not a setting.** A feed can be on and still have
  no quote for a symbol (small LSE listings especially). The demo key prices
  roughly one holding in eleven. So do not branch the copy on `quotesEnabled`
  alone: `InvestScreen` counts `holdingPrice(data, h).live` and says "N of M
  holdings priced live", and `HoldingScreen` has a third state — "Your price — no
  quote for this symbol" — between live and feed-off. Saying "live feed not
  connected" while the feed is connected and working is a lie the user catches.
- **A live feed is paced by the poller, not by its age.** A Yahoo batch is the
  exchange's own last trade, so it is polled every second (`QUOTES_LIVE_TTL_MS`
  = `QUOTES_POLL_MS` = 1000); Twelve Data's delayed free tier keeps
  `QUOTES_TTL_MS` (5 min). `wantsRefresh` returns **true** for a Yahoo batch
  rather than comparing its age, because a 1s tick against a 1s TTL skips every
  other tick — the measured cadence was 2000ms until that gate was removed. The
  timer is the throttle, and two guards keep a second's cadence honest: one
  request in flight at a time (`quotesBusy`), and consecutive failures backing
  off 5s → 15s → 60s, so a rate limit costs a minute rather than the day's
  quota. One request per poll, not one per symbol — the proxy takes the whole
  batch in a single call. Worth knowing before raising the cadence again: one
  request a second is 86,400 a day against Cloudflare's 100,000 free ceiling.
- **A holding's subtitle is its ticker and its venue, and nothing else.**
  `holdingSubtitle` (`logic/instrumentFields.ts`) gives `CSH2 · LSE`; the kind
  and the currency are already the name above and the figure below, and
  `MONEY MARKET · LSE · GBP` left out the one identifier the user uses. A fund
  or a fixed-term investment has no ticker, so it keeps its kind and currency.
  The rule lives in `logic/`, not the screen, and `tests/instrumentFields.test.mjs`
  sweeps every tickered kind.
- **The feed tracks on its own, and a failure is not an empty wait.** `AppState`
  re-polls on a timer at `QUOTES_TTL_MS` and again whenever the app returns to
  the foreground (a phone locked for an hour must not show an hour-old price as
  current). The timer skips a fetch when the batch on screen is younger than the
  TTL — that policy is `wantsRefresh` in `logic/quotes.ts`, not inline in the
  effect, so a test can pin it. The hero note checks `quotesError` *before* the
  loading states: a rejected key and "still loading" look identical otherwise,
  and the user waits for a figure that is never coming. The error leads only when
  no usable batch is on screen; with one, the age of the prices shown is the
  more useful truth.
- **An instrument's identity is symbol + exchange, not symbol.** `VOD` is Vodafone
  on LSE (GBP) and Vodacom on JSE (ZAC); the provider returns both, plus the same
  symbol on NASDAQ, IEX, XETR and more. Key search results and the current pick on
  `${symbol}:${exchange}` and hold the whole `Instrument`. Keying on `symbol` alone
  silently swaps one company for another, and the currency with it. **Known limit,
  deliberate for now:** `Holding` does not store the exchange, so quote lookup is
  still symbol-keyed. Two holdings of the same symbol on different exchanges would
  share one quote. Threading `exchange` through `Holding`, the mutation layer and
  `Quotes` is the fix if that ever matters.
- **Price tracking is always on — it is not a setting.** Prices track
  continuously; there is no toggle to switch them off. The key that a provider
  needs is held on-device and sent only to that provider; there is no server, so
  the app cannot hide a key for the user.
- **Income holdings compound; a fixed term does not.** A fund or a money-market
  line is bought to earn a yield that is left invested, so its interest earns
  interest in turn: `InterestPlan.compound` is set by `incomePlan` and by
  `planForHolding` for an income holding, and never for a `Term`. A fixed deposit
  and a treasury bill pay a stated amount on a stated day, so compounding one
  would invent money — that is why `term.ts` stays linear and the two must not be
  merged. The arithmetic is `basis × ((1 + r)^(days/365) − 1)` per stretch, with
  `balanceAt` giving the grown balance so the daily line and the accrued figure
  agree; each period compounds from the balance grown so far, not from the
  original cost, or the periods would not sum to the whole-span figure (a test
  pins that sum). **The rate type decides the convention:** AER/APY are
  *effective* — the quoted figure already includes compounding, so a year yields
  exactly it and daily growth is its 365th root; Gross/APR are *nominal*, quoted
  before compounding, so a year of daily compounding yields more. Mixing them
  overstates one and understates the other, so `compoundOver` branches on
  `plan.rateType`. A rate the user labelled **Simple** never compounds whatever
  the plan asks — the label is a promise. Rate changes and top-ups still apply
  forward only under compounding: a past period recomputes at the rate that held
  then and on the money at work then, so posted entries are left alone.
- **A rate change applies forward only — it never restates the past.** A fund or
  money-market rate is a fact that holds for a span, so changing it must not move
  the interest already posted. The holding carries a dated `rateChanges` schedule
  (`rate` is the figure in force now; the schedule holds the earlier ones), and
  `rateAt` reads the rate in force on a given day. Interest for a past period is
  worked out at the rate that held *then*, so the entries already posted recompute
  to the same figure and reconciliation leaves them alone — the exact mirror of
  how a top-up earns only from its own day. The editor dates a change to today
  (`updateHolding` passes `asOf`), the preview carries the same schedule the save
  will write, and a change dated on the day income began (nothing accrued yet) or
  corrected back to the current rate simply replaces the rate with no schedule
  left behind. Do not go back to recomputing the whole span at the current rate:
  that rewrites posted history, which is the bug this fixes.
- **A rollover is a new contract, so a new rate is written to the new term
  only.** `rolloverTermInto` takes `opts.rate`; when the user gives one it lands
  on the fresh holding and the old term keeps the rate it earned at. Absent, the
  old rate carries over — the common renewal, where the bank renewed the same
  product. Both are one code path (`carriedRate`/`nextRate`), so the face value
  and the stored rate cannot disagree. Writing the new rate back onto the closed
  term would restate interest that was already posted — the same class of bug as
  the rate-change rule above, one record over.
- **A rollover cannot be dated in the future.** `opts.asOf` is the store's day
  (`ymd(data.today)`), and a date after it is refused. The mutation stays
  clock-free, so a caller with no `asOf` keeps the old behaviour; the screen is
  what supplies it. The date field also carries `maxDate`, so the picker cannot
  offer a day the guard would reject — the guard is the enforcement, the picker
  the courtesy.
- **A closed term still shows a card.** The maturity card renders only while the
  term is open, so redeeming used to make the card vanish with no record that
  anything had happened — the money moved and the screen looked untouched.
  `ClosedTermCard` now stands in its place: REDEEMED with the day, or ROLLED OVER
  with a way into the term that carries the money on. A card that disappears
  after a money-moving action reads as a failed tap.
- **An action whose only result is an absence needs a word.** Clearing the
  ledger leaves a screen that looks like a tap that did nothing, and the row
  that did it has already collapsed back to its resting state. `Toast`
  (`ui/components.tsx`) is raised from the store (`showToast`) and drawn once in
  `Root`, over the tab bar and above any sheet, so any screen can say something
  happened without growing its own banner. It takes no taps
  (`pointerEvents: none`) and clears itself after `TOAST_MS` (2600) — a
  confirmation that needs dismissing is a dialog. Clearing and resetting to the
  sample both raise one.
- **A confirmation's buttons stack; they do not share a row.** "Yes, clear
  everything" is a full sentence, and half a card's width is not enough for it:
  the label overflowed its button and ran past the border, which is what "the
  Clear all data button needs some horizontal spacing" was. One button per line
  cannot run out of room, whatever the label says.
- **An outline carries the colour of the thing it does.** `dangerOutline` is the
  way out (a red border and red ink on the surface); `posOutline` is its mirror
  for an action that continues the money rather than ending it — *Roll over* on a
  matured term, beside the primary *Cash out*. A `ghost` button beside a primary
  reads as a second, lesser action and hides what the action means.
- **"Cash out" is the word for redeeming a term, not "Redeem to account".** The
  user asked for a shorter, plainer word; the money lands in the account as cash,
  which is exactly what the button does. The confirm button says the same.
- **Cancel is a red outline, not a red fill.** `Button`'s `dangerOutline`
  variant fills with the surface and colours only the border and the ink, so the
  way out reads as the way out rather than as a second destructive action. It is
  also sized to its own label (`paddingHorizontal`) while the action beside it
  takes `flex: 1` — the cancel should never be the wider of the two.
- **The centre band's position is arithmetic on `WHEEL_LABEL_H`, so the label's
  height must be that constant.** The band's `top` is `floor(rows/2)*rowH +
  WHEEL_LABEL_H - BAND_AIR`, and the label's height used to be left to the text —
  a line box that rounds up, a different face, a translated word. Measured: band
  22..54 against a row at 28..56, so the band sat 4px high and the bottom of the
  row *above* showed inside the highlight, which read as the highlight marking the
  wrong date. `s.wheelLabel` pins `height` and `lineHeight` to the constant, so the
  band's centre lands on the row's centre (offset 0). `BAND_AIR` is 2, not 6: at 6
  it was a fifth of a 28px compact row of neighbouring digits. The compact wheel
  also turns at 2px per pixel of finger (`COMPACT_DRAG`), not 3 — 3 overshot the
  row the finger aimed at.
- **A date wheel inside a card takes `compact`, and every row measurement must
  come from that one number.** The maturity card is several blocks down a
  holding screen, so a full-height wheel there pushed the buttons that act on the
  date off the bottom of the phone. `DateField`'s `compact` drops the row from 34
  to 28px and `Wheel` takes `rowH`; the row height, the drum's offset, the snap
  arithmetic (`wheelSnapIndex` takes the row as an argument) **and the centre
  band** all read it. The band used to be placed by a hard-coded
  `top: WHEEL_ROW + 20`, which silently stops matching the moment the row
  changes — a compact wheel would then draw its rules across the wrong row.
  Measured after: wheel 84px (3 × 28), band at top 28 with height 28, and a 5px
  nudge still commits nothing. Sheet pickers keep the default; only a picker that
  opens inside a card already on screen is compact.

### Logo and icons

The mark is hand-built vector art, not AI. `design/logo/src/make_logo.py` emits
plain SVG from coordinate geometry — the SVG is the source of truth and the PNGs
are rasterised from it, so a colour or angle change is one edit and a re-render.
Three concepts exist (ribbon, origami, note); **ribbon is chosen and ships.**

- Regenerate: `python3 design/logo/src/make_logo.py` → `design/logo/out/*.svg`.
- Rasterise with headless Chromium (`omitBackground: true` for transparency), run
  from `app/` so `playwright-core` resolves.
- `assets/icon.png` is full-bleed and square on purpose: the OS applies its own
  rounded mask, so a pre-rounded icon gets double-masked on iOS.
- `assets/adaptive-icon.png` is Android's transparent foreground; the mark is
  smaller there because Android crops the outer third. Background is in `app.json`.
- Brand blue is `#2f6bff` (light) / `#5b8cff` (dark) — see `src/ui/theme.ts`.
- **AI image models were tried and rejected for this:** the free tier exposes one
  small model, ignores styling instructions, gives a near-white rather than
  transparent background, and is rate-limited to one image per 45 seconds. Use them
  for mood art, never for a mark.

### Insight

- **The tab is drawn three ways in `app/mockups/`**, and a change to it is
  compared against one of them rather than described from memory:
  - `insight.html` — the current layout: six pages, five frames each (the top,
    the rest of the page, filtered to one wallet or currency, empty, and dark).
    The five states are the ones every page has, so a page that cannot fill one
    is a page with a gap.
  - `insight-v2.html` — "one screen, one question": no page scrolls, three rows
    then a link to the full list, the strip replaced by six pips, and the foot of
    every page naming the page before and after. Its pushed pages carry the detail
    the six cannot: categories **grounded** (each holds its own payments, newest
    first, on one rail with the total at the top) and transactions read as a
    **timeline** — a rail, a dot per entry, the balance after each one. Its frames
    use plain ids (`#Spending`, `#categories`) so a pasted link works; a link to an
    anchor *inside* a frame is not usable, because the jump cuts the frame's head
    off — point at the frame. Its Cashflow comparison series (and the same chart
    in `insight.html`) is a **solid violet** (`#7A5AF8`), not a dashed grey: the
    owner asked for the previous period to be a colour of its own rather than a
    faint copy of the line it is compared with. The app's own rule — the
    comparison drawn dashed behind the series — still stands in the app.
    **Every page carries a one-line note under its name** ("Where did the money
    go?"), the question the page answers, so a screen says what it is for without
    a caption. **Cashflow is a period-to-period comparison**, from a card the
    owner sent: the question, today's figure, a Cash flow / Expenses / Income
    control, three lines (current period, the period before, the same period last
    year) over labelled gridlines, and a key naming all three. **A currency row
    opens that currency** — the balance trend (today's figure, the change against
    the period before, the line and its fill) and then the accounts that make the
    figure; an Assets row opens the same page for its wallet. The mockup says
    **currency**, never "ledger", which is the app's internal word for the same
    thing. **Assets carries the same trend over the year** — its period picker
    says *This year*, so the line is twelve months, and a currency's picker says
    *This month*, so its line is thirty-one days: the picker is the span, and the
    card names the span beside its title. **The net worth says it is an
    estimate** — "Every account, converted into GBP — an estimate" — because it
    sums accounts held in several currencies. **Short numbers has its own frame**
    (Assets with the setting on: `£46.9k`, with the exact figure under the hero),
    and the mockup shortens **above 1,000**, which is the app's own rule (`BIG`
    in `logic/money.ts`, pinned at 1000 by `tests/money.test.mjs`).
  - `insight-styles.html` — five alternative directions (Statement, Bento,
    Focus, Timeline, Chart), three pages each.
  - `insight-styles-2.html` — ten more (Flip, Gauge, Two panes, Feed, Calendar,
    Rings, Typographic, Delta, Carousel, Terminal), three pages each. The two
    style files cross-link; the first covers A–E and the second F–O.
  **A mockup's links are real anchors** (`#<style>-<page>` on each frame), so
  "next page" actually opens the next page and a design can be walked rather
  than scrolled past. Keep that property when editing one: a footer link whose
  target has no id is a dead control, and it reads as a broken design.

- **Every Insight page carries its question under its name.** `PAGE_NOTES` in
  `InsightScreen.tsx` is one map from a page to the sentence it answers
  ("Where did the money go?", "What is coming up, and when?"), drawn once under
  the strip, so a page cannot be added without one and the note cannot disagree
  with the page it sits under. It is read from `page` (the pager's own index), so
  it changes with the page the user is on rather than with a separate state.
- **The Spending page is a statement, not just a ring.** The card is titled
  *By category* with the question *What took the most?* under it (period-neutral:
  the chip above already names the window, and a card that said "this month" over
  "Last month" contradicts itself). Its legend rows carry **the amount, the share
  and a chevron** — `Legend`'s `formatValue` and `chevron` — because a ring that
  only says "57%" leaves the user to work the money out. When a row carries its
  figure the percentage drops to the quiet face: one of the two is the weight, and
  two bold figures side by side read as one number split in half.
- **The rows are the way in.** A slice you can see and not open is a dead end, so
  the legend rows and the *All N categories* card both push `spendDetail`
  (`screens/SpendDetailScreen.tsx`), which lists every category in the window with
  the payments behind it; a payment row opens the transaction editor. The route's
  id is `currency|start|end`, so the page reports the window the user was looking
  at rather than the window of the day it was opened.
- **The sentence under the card is a comparison, not a restatement.** It reads the
  same category in `range.prev` and says how much more or less it was ("Bills &
  Utilities is £1,246.09 more than Nov 2026."). A custom window has no named
  predecessor, so the sentence is simply absent rather than inventing a baseline.
  The share ("Bills & Utilities alone is 57% of the month.") is the separate note
  block with the accent rule, because the two answer different questions.
- **What the mockup shows and the app deliberately does not.** `insight-v2.html`'s
  Spending frame draws a "3 / 6" pip bar, a big page title and a foot of
  previous/next cards; the app keeps the chip strip as the navigation (it is one
  control, and the note under it now names the page), so the pips and the foot are
  not built. The mockup's ring also draws three slices against a centre figure
  that is the whole month's spend — a ring that does not add up to its own centre.
  The app keeps `TOP_CATEGORIES` slices plus an *Other* slice so the ring always
  totals the figure in the middle; the *All N categories* card is what opens the
  rest.
- **A closed term's ledger rows are generated from its own split.** `demo.ts`'s
  `closeRows` builds the principal (an `internal` movement), the interest, the
  penalty and the clawback from the same `redeemSplit`/`withdrawSplit` the
  mutations use, for all four closed terms — so the seed and a real close cannot
  show two pictures of the same thing, and `termCashBack` reconciles with the rows
  the demo carries. `Transaction.internal` is the flag that makes the principal
  neither income nor spending: it moves the balance and nothing else, and it
  round-trips through `store.ts` only when true.

- **The foot of every page names the page before and the page after.** `PageFoot`
  is one component rendered by `PageShell` **outside** the page's scroller, so it
  says what is next wherever the page happens to be scrolled to. It is the
  mockup's rule ("the foot always says what is next") and it makes the six a
  walk: Summary → Assets → Spending → Cashflow → Outlook → Balance → Summary.
  `goTo` takes a **page** index (it adds `FIRST` itself, then picks the nearest
  ring copy), so the foot names its neighbours in `PAGES` and wraps them there.
  Passing the slot index looked plausible — Summary is slot 1, 1 + 1 = 2 = the
  Spending page — and skipped Assets entirely, which is exactly the kind of
  off-by-one a screenshot catches and a type does not.
- **A page shows three rows, then the way to the rest.** Two different devices,
  because the two lists are different shapes. `LinkCard` is a row that opens
  where the whole list lives, used where such a place exists (Assets › *All N
  wallets* → the Wallets tab). Where the list is the record itself and has no
  home elsewhere (Outlook's due payments, Cashflow's transactions, Balance's
  currencies) the list goes through `CappedList` with a low `initial` and its own
  *Show more*, so nothing is hidden and no row loses its own tap. Do not cap a
  list of openable rows and leave no way through — that is a dead end.
- **Each page's card asks its question.** *Net worth — Am I worth more than
  before?*, *By category — What took the most?*, *Period to period comparison —
  How am I doing against the period before?*, *Next 30 days — What is coming out,
  and what will be left?*, *Currencies — What have I got, in each currency?* The
  title is bold and the question is `cardQ`, one quiet line under it. The mockup's
  chart card asked "versus the previous period and the same period last year"; the
  app's comparison series is the window immediately before, so the question says
  that rather than promising a year the chart does not draw.
- **The note at the foot of a card is one reading the rows cannot state.**
  `InsightNote` (the accent rule) carries it: "You kept 36% of what came in",
  "64% of your worth is invested", "GBP is 90% of the total, converted". It is
  computed from the same figures above it, never typed, and it is absent when
  the figures cannot support it (no income, nothing spent) rather than printing
  a zero.

- **The Outlook card states the split, and never prints a plan's stored date.**
  Three rows — *Out*, *In*, *Net* — then the projected balance, because a single
  "Upcoming" figure netted the salary against the rent and read as money coming
  in when most of the list was bills. A side with no payments is not drawn: a row
  of zero is not a figure. And `Planned.next` is the **oldest occurrence still
  owed**, not the next due date — `plannedNextDue(pl, today)` rolls it forward,
  and that is what a row about a future window prints. Printing the stored date
  put "104 days ago" under a payment due in 18. When the roll-forward moved the
  plan, the row says how far behind it is (`3 overdue`, the same word Budgets
  uses), because a plan three months behind must not read as one payment due.

- **A detail page is a list of lists, so the cap has to be per list.** `spendDetail`
  groups the window's payments by category and the categories go through
  `CappedList` — but each group's payments were a bare `.map`, so one category
  with 300 entries mounted 300 rows inside a list capped at 50. Each group is its
  own `CappedList` (five open, twenty per *Show more*), which is the same rule the
  Budgets tab needed: the cap is a view limit per list, never a data one.
- **In a grouped list the header carries the glyph and the rows carry a dot.** A
  payment is one entry in its category, not another category, so repeating the
  category's emoji on every row made a column of identical icons down the page
  (the mockup draws a dot). The dot sits in an Avatar-sized box so the titles stay
  on one left edge, and the header's second line is the count and the share only
  ("4 payments · 57%") — "of the spend" was clipped by the amount beside it.

- **Insight's currency list is the user's currencies, not just the ones with
  transactions.** `currenciesPresent()` reads transactions, so a currency added in
  Settings but not yet used had no chip and could not be reported on. Union it with
  `activeCurrencies`.
- **A helper's default `today` is a trap in a screen.** `plannedFor(data, cur)`
  silently used `DEMO_TODAY` — the seed's day — so Insight's "Next 30 days" ran
  from 6 November while the day count beside each row read from the real today.
  Every row said "in -27 days", and payments that had already gone by sat inside
  a window labelled *Next* 30 days. The screen must pass `data.today`
  (`plannedFor(data, cur, data.today)`), and `tests/insightPager.test.mjs` scans
  for it. The same call in `BudgetsScreen` had the same fault.
- **`daysUntil` floors both sides to midnight.** `data.today` is `new Date()` with
  a time of day, so subtracting it from a midnight date made anything due *today*
  read "in -1 days". And the copy must not print a raw negative: a date that has
  passed reads "27 days ago" / "yesterday", never "in -27 days".
- **A percentage change divides by the baseline's SIZE.** `pctChange` divided by
  the signed baseline, so a net that climbed from −£1,000 to +£50 reported −105%
  and the Summary card painted it red. `Math.abs(before)`.
- **`ListPicker` draws no glyph it was not given.** The trigger fell back to a
  `▫️` when an option carried no `lead`, so the Insight filters showed a white
  square before "This month". Two panels could also be open at once — tapping a
  second picker left the first over the page — so a module-level `openPickers`
  set closes the others on open. And a row holding two pickers needs
  `alignItems: 'flex-start'`: with `center`, opening one panel floated the picker
  beside it halfway down the screen.
- **The cash-flow forecast is a 30-day window, and says so.** `plannedFor()`
  filters to `FORECAST_DAYS` (30) from `TODAY` and sorts by due date;
  `plannedLater()` counts what falls beyond it, and the card states that count so
  "next 30 days" is visibly a subset. Amounts are only ever totalled within one
  currency — `plannedAmount()` converts solely for the "all currencies" view, which
  is labelled an estimate.
- **An insight window is a `PeriodRange`, so the baseline travels with it.** Named
  periods come from `periodRange()`, which carries `prev` — the *named* period one
  step back. A custom window has no named predecessor, so `previousSpan()` walks
  the same number of days immediately before it. `compareRange()` then picks the
  baseline the mode asks for: `Previous period` uses `range.prev`; `Previous year`
  shifts the *actual* window by a year (the prototype read `prev` here too, so it
  showed the previous month — this fixed that); `Past date` builds a same-length
  window ending on the user's date, falling back to `prev` while the date is empty
  or malformed. A custom count is clamped by `customRange()` to 1…`CUSTOM_MAX`, so
  "0", "-3" or a stray keypress cannot run the window backwards or span millennia.
- **The date is picked on a scroll wheel, not drilled down.** `DateField`
  (`ui/forms.tsx`) opens three snapped columns — day, month, year — under one
  centre band, so a date is one scroll rather than the old three taps (open,
  year, month, day). Each wheel turn commits at once, so the field always shows
  what sits under the band; `Done` only closes the panel. The arithmetic is
  `logic/wheel.ts` and is tested: `wheelDays` reads the month's real length (29
  February in a leap year, never 31 in April), and `clampWheelDay` pulls the day
  back when the month or year shortens under it — turning 31 January to February
  lands on the 28th (29th in a leap year) rather than emitting an impossible
  date. The year column runs newest-first down to `minYear`, and `maxDate` caps
  the year column so a comparison can only look backwards. Months show as
  three-letter names (`Jan`), so a probe looking for the full word will miss
  them. The row height (`WHEEL_ROW`) is both the row's height and the snap
  interval — change one without the other and the wheel settles between rows.
  **The wheel is a drum, and the drum is the design.** Five rows (three with
  `compact`, for a wheel inside a card already on screen), the centre one on the
  band and the two either side fading to 0.18 and shrinking to 0.88. The fade is
  driven by the scroll offset through `Animated.interpolate`, so it travels with
  the finger instead of stepping — and the last pixel or two onto a boundary is
  closed with an animated `scrollTo`, because neither platform animates that
  part. A tap on a row animates the column to it. It was three flat rows with no
  fade and no motion, which read as three cramped lists rather than a picker;
  `tests/wheel.test.mjs` pins the row count, the fade, the animation and the
  panel's padding so it cannot flatten again.
  **The drum carries three copies of the column, and re-centres on the middle
  one silently.** December has to be followed by January and the 31st by the 1st,
  or reaching them means dragging the whole column back. After each turn settles,
  the drum springs to the row it landed on and then `setValue`s the same row in
  the middle copy — identical pixels, so the jump cannot be seen; `live` is a ref
  precisely so the rebase reads the current `n`, not the render that made the
  pan. Three numbers are part of the same feel: `WHEEL_DRAG` (1.6) turns the drum
  faster than the finger, the fling projects 120 ms rather than 50, and
  `BAND_AIR` (6) makes the band taller than its row so the value sits in space
  rather than against the rules. **The settle is a snappy spring
  (friction 30, tension 500), not a floaty one**: at the old 9/120 the drum
  glided for about half a second after the finger had gone, which was reported
  as the wheel being "played in slow motion". Measured, the column now comes to
  rest ~170 ms after the release. Two rules the copies obey: **a column only
  repeats when it is long enough to need to** (`n >= rows * 2` — three copies of
  a two-year span showed "2026 2025 2026" in a compact window), and **a turn that
  lands on a row the field refuses parks the drum on the nearest allowed row**
  (`nearestAllowed`). The narrow span a matured term allows made the wheel look
  stuck: the drum moved, the value did not, and nothing said why. A compact wheel
  also turns faster (`COMPACT_DRAG` 3 vs 1.6), because three rows inside a card
  give a finger half the room a sheet wheel has.
  **An opened panel is brought into view, because its field is a button.** The
  wheels open below the Date row; at the foot of a long form that put the whole
  panel past the bottom of the sheet, so the user saw the top edge of a box and
  nothing else. The focus-reveal in `ui/keyboard.ts` only fires for inputs, so
  `Sheet` exposes its scroller through `SheetScroll` and `DateField` asks it to
  reveal the panel one frame after opening (`revealElement` is the web half;
  a device measures the panel and the scroller in page pixels). Measured: panel
  top 815 → 516 with its bottom at 860 in a 900px viewport.
  The custom window is entered only through the "Custom…" panel; there are
  deliberately no quick chips for the common short windows (4 days, 2 weeks …) —
  the number-and-unit panel is the single place a window is set.
- **An insight's transactions open, like everywhere else.** The list at the foot of
  the screen is the same rows as the account view, so each one pushes
  `editTransaction` — a figure you cannot trace back to its entry is a dead end.

### Testing the app in a browser

- **Use Playwright, not the interactive browser tool.** The device-frame preview
  makes the raised `+` FAB unreliable to hit through the browser tool.
  `playwright-core` is a devDependency; launch Chromium with
  `executablePath: '/usr/lib/chromium/chromium'` and `--no-sandbox`, run scripts
  from `app/` (or Node will not resolve the package), seed the `allfold.*`
  localStorage keys, then click `getByLabel('Add transaction')`.
- **The demo ledger opens the notices sheet on the first paint.** It has budgets
  near their limit and planned payments due, so `NoticeSheet` covers the app —
  including the tab bar — and every click under it is intercepted. Playwright
  reports this as "`<div>` … intercepts pointer events" on the tab you are
  clicking, which reads exactly like a layout bug and is not one. Dismiss the
  sheet, or drive a fresh ledger (setup → "Skip for now"), before asserting
  anything about the frame.
- **The trap:** the "From" row and the "To account" row show identical account
  labels, so `getByText('🟣 Starling')` matches both and `.first()` silently picks
  the wrong row — a test that looks like a balance bug when the app is correct.
  Anchor the click to the row by comparing `boundingBox().y` against the `From` /
  `To wallet` / `To account` label positions.
- **"Bold" is a font family here, not a `font-weight`.** The app has no variable
  font: `font.bold` resolves to the family `Satoshi_700Bold` and the body face is
  `Satoshi_500Medium`, and *both* report `font-weight: 400`. A probe that tests
  `/700|bold/.test(el.style.fontWeight)` sees "not bold" for text that is
  perfectly bold, which nearly led to reporting a phantom residual frame on a
  correct build. Test `getComputedStyle(el).fontFamily` for `bold`, or read the
  colour instead. Same class of error as `adjustsFontSizeToFit`: the web build
  does not implement the thing the native prop name implies.
- Verified end to end 2026-11-06 (reads `allfold.data.v1`, `balanceMinor`):
  - same currency — £100 Monzo→Starling: Monzo −10000, Starling +10000 minor;
  - cross currency — 20 GBP → 23.97 EUR at the live rate, and overriding the
    arriving side to 20 EUR back-solved 16.69 GBP; saved Monzo −£16.69 and Wise
    +€20.00 with the achieved `rate` stored.
- Delete any `tmp-*.mjs` script when done; the repo should stay clean.
- **The whole procedure is a skill: `.agents/skills/allfold-verify/`.** It holds
  the invariants, how to start the server, a console-error probe
  (`scripts/probe.mjs`) and a WCAG contrast walker (`scripts/contrast.mjs`), plus
  a dated `references/findings.md`. Run it rather than re-deriving these steps;
  both scripts resolve `playwright-core` from `app/` via `createRequire` (ESM
  ignores `NODE_PATH`, so a plain import from inside `.agents/` fails). The
  contrast walker skips emoji glyphs (`--include-emoji` to include them): with no
  emoji font installed they draw as black boxes and every one reads as a failure.
- **Design judgement is one skill: `.agents/skills/allfold-design/`.** It merges
  the old `ux-audit` (its 132-item checklist is `references/checklist.md`, its
  report format is `references/worked-example.md`) with the four design skills
  that live in the plugin cache — `ios-design-review`'s ten dimensions and 0-10
  scoring, `swiftui-patterns`' state/identity/performance ideas re-mapped to
  React, `liquid-glass-design`'s layering rules (scoped: the app has no glass and
  must not fake one), and `accessibility`'s WCAG 2.2 mapping to RN props. Use it
  for "review the design", "check the screens", "does this feel iOS", "polish
  this", or any accessibility question. `scripts/measure-targets.mjs` sweeps the
  live build for controls under 44pt and text under 12 — and **fails loudly if
  the app did not render**, because a blank page measures nothing and would
  report PASS.

---

# A note on the removed prototype

Earlier phases were ported from a Phase 0 clickable prototype (`prototype/`, plain
HTML/CSS/JS). It has since been **removed** — the app in `app/` superseded it and
is now the design of record. The full file map, the serving quirks (`serve.py`,
`no-store`, the `?v=` build stamp) and the prototype's own 61-check suite went with
it; they described a tree that no longer exists.

A few facts from that section are still true of the app and are kept here:

- **The currency rule.** Every currency is a separate ledger. Balances,
  transactions and totals are never added across currencies. Where a single figure
  is unavoidable (the combined estimate on Wallets), it is labelled a converted
  estimate.
- **Satoshi is self-hosted**, not fetched from a CDN — a finance app should not
  depend on a third-party font host, and this keeps it working offline. The app's
  copy lives in `app/assets/fonts/` (four woff2). Fontshare ships 400/500/700/900
  only, so the `@font-face` blocks declare ranges (`font-weight: 600 800`) rather
  than let the browser synthesise a fake bold for the 600/650/750 weights used.
  Check the licence before shipping commercially.
- **Ticker logos are not bundled.** The prototype shipped a folder of company
  logos (trademarks, fetched from a third-party host); the app does not. Where the
  provider has no logo the app draws a **monogram**, which is the common case, not
  an error state. The real app should get logos from its market-data provider and
  re-check terms before shipping commercially.
- **The browser automation tool does not dispatch `input` events**, so typing in
  the stock search will not visibly filter when driven by that tool. The filter
  logic is correct and unit-tested; verify it by hand in a real browser.

---

# Open items

### FX wording — done (2026-12-06)

The transfer forms said "From the live rate: …" and the conversion chip said
"· live rate"; both broke the never-say-live rule. The pass is done across FX and
quotes together, as asked:

- the rate line is **"Market exchange rates ({age})"** (`rate.fresh`);
- Settings' rate row is **"Exchange rates"** / "Market rates, refreshed every few
  minutes" (`settings.referenceRate` / `…Sub`) — it said "a daily reference feed,
  not a live trading rate", which was wrong twice over;
- a transfer's own rate reads **"At the market rate: 1 GBP = …"** and the chip
  **"· market rate"**;
- the onboarding line is "Rates are market rates, refreshed every few minutes".

Quotes keep `DELAY_NOTE` ("Free feeds are delayed, not tick-by-tick") — that is
still true and still the only caveat they carry.

### FX is intraday, through the app's own proxy

Measured, repeatedly — the list stays because it is what ruled the alternatives
out, not because it is still the state:

- `api.exchangerate.fun` — CORS `*`, and **about hourly**: one update per hour,
  timestamped at the top of the hour. A reference rate, not intraday. It is now
  one of the two sources *inside* the proxy, not the app's feed.
- `open.er-api.com` (the previous feed) — CORS `*`, but **daily**: one update per
  day, ~20h old in practice.
- `fawazahmed` on jsdelivr — CORS `*`, also **daily** (a `date` field, no time).
- `frankfurter` (ECB) — no CORS, and daily.
- **Yahoo FX** (`query1.finance.yahoo.com/v8/finance/chart/GBPUSD=X`) — genuinely
  **intraday (~1 min old)**, but **no CORS header**, and rate-limits with 429.
- Public CORS proxies (allorigins, corsproxy.io, codetabs) were tried: 403, 502 and
  timeouts. Not dependable.

So intraday FX needs a server-side proxy we control, and the app has one:
`worker/` deploys `allfold-fx-proxy`, and `RATES_ENDPOINT` points at it. It merges
Yahoo's minute figures over the hourly reference table (so the 23 currencies
Yahoo lacks keep a value) and answers the shape `parseRatesResponse` already
reads. The rate line says **"Market exchange rates ({age})"** — the age is the
print's own age, and the app never claims "live": on a closed market the newest
print is hours old and the line says so. Jeremy expected real-time once and was
told it was live; that expectation is the bug to avoid repeating.

### Google sign-in — built, and its server half is verified

The flow is complete in code: `logic/googleAuth.ts` (authorize URL, PKCE,
redirect parse, token calls — pure, injected `fetch`), `ui/auth.ts` (the browser,
the redirect, the keystore), `AccountBackupScreen` (the door, via Settings ›
Account) and `AppState.signIn`. **Two facts, both measured, decide whether it
works:**

- **The OAuth client is a *web* client, so Google will not exchange a code
  without its secret.** Posting a bogus code to `oauth2.googleapis.com/token`
  with the client id in `app.json` answers `invalid_request: client_secret is
  missing`. A secret cannot ship in a bundle, so `workers/yahoo-quotes/src/token.mjs`
  does the exchange at `POST /token`, reading `GOOGLE_CLIENT_ID` /
  `GOOGLE_CLIENT_SECRET` from the Worker's secrets. `workerTokenUrl()` derives the
  address from the redirect URI, so the two can never point at different hosts;
  a build with a custom-scheme redirect keeps the direct exchange.
- **The worker is deployed and holds both secrets (2026-12-06).** They were set
  in the Cloudflare dashboard (Workers & Pages → the worker → Settings →
  Variables and Secrets, type Secret), which is the door to offer an owner who
  has the value and no terminal — a secret must never pass through chat, a
  command line or a file in the repo. The secret is only in Google Cloud Console
  → Credentials, so only the owner can supply it.

  Three probes prove the server half without a login:
  - `GET /oauth?code=x&state=y` → **200** HTML bounce page;
  - `POST /token` with a body but no verifier → **400 "No PKCE verifier."**
    (was 501 before the secrets);
  - `POST /token` with a plausible fake code and a real verifier →
    **400 "invalid_grant: Bad Request"** — Google accepted the id/secret pair and
    rejected only the code. `invalid_client` there would mean the pair is wrong.

  And the authorize URL itself was fetched with the app's own parameters:
  Google answers **302 to its sign-in page**, not `redirect_uri_mismatch`, so the
  worker's `/oauth` is a registered redirect URI for that client.

**Still unproven:** one real sign-in on a device, and the Drive upload behind it.
Do not claim the backup works until an email appears in Settings › Account and a
file lands in `appDataFolder`.

### The FX proxy (`worker/`) — deployed

`worker/` is a Cloudflare Worker, **`allfold-fx-proxy`**, live at
`https://allfold-fx-proxy.solomonodonkor79.workers.dev`. It answers the shape the
app's parser reads (`{ base: 'USD', timestamp, rates }`, units per USD) from
Yahoo's spark endpoint — the only source found that updates **intraday** and
which a browser cannot read because it sends no CORS header — and lays those
figures over the hourly reference feed so a currency Yahoo lacks keeps a value.
One module, no dependencies; `worker/package.json` marks the folder ESM so Node
can import it in tests.

- **`/latest?base=USD` is the only route the app uses**; `/health` is the
  liveness check and anything else is a 404. The base is fixed to USD, and a
  request for another base is a 400 rather than a silently different table.
- **It also serves the app's public pages** (`src/pages.js`): `/` (or `/home`),
  `/privacy`, `/terms`. Static HTML, no scripts, no fonts, no third-party
  requests. They exist because Google's OAuth consent screen will not publish an
  app without a home page and a privacy policy, and the app has no website; the
  text is written to what the build actually does (ledger on the device, sign-in
  optional, only a sealed backup leaves). `tests/pages.test.mjs` pins the routes
  and that no page carries a `<script` tag.
- **Sync rides the same Worker, and it is deployed.** `worker/src/vault.js`
  answers `GET/PUT /vault` and `GET/POST /blobs`; the `ALLFOLD_KV` namespace
  exists and its id is committed in `worker/wrangler.toml` (a namespace id is not
  a secret). Identity comes from the caller's own Google token, so an
  unauthenticated request is a 401 on every sync route.
- **An error is never cached.** `json()` in `worker/src/index.js` sets
  `no-store` for any status ≥ 400 and the 60s freshness header only for a real
  table. This is not hygiene: after sync was deployed, `/vault` answered a cached
  **404 "Not found. Try /latest"** and `PUT /vault` a cached **405** for up to a
  minute, which reads exactly like a route that was never added. A deploy that
  adds a route must not be masked by the previous one's 404.
- **It never answers 200 with a half-read table.** Both sources unreadable is a
  502, which the app already handles by keeping its cached rate and labelling it
  stale.
- **The cache is the freshness ceiling.** The edge holds a table for 60 seconds,
  so N devices cost one upstream rebuild a minute.
- **Deploy:** `cd worker && npx wrangler deploy`. In this workspace the Cloudflare
  token arrives as a secret; note it was found under the key
  `CLOUDFLARE_ACCOUNT_ID` (holding a token that starts `cfut_`), so the real
  account id has to be read back from `GET /accounts` and passed explicitly:
  `CLOUDFLARE_API_TOKEN="$CLOUDFLARE_ACCOUNT_ID" CLOUDFLARE_ACCOUNT_ID=<id> npx wrangler deploy`.
  Check `env | grep -i cloudflare` before assuming a name. The real account id
  for this deployment is `a36bf50ea71881566472169f74b52fdc`. A deploy keeps the
  Worker's own secrets (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), so sign-in
  survives it, and the way to prove a new route landed is to ask it: for
  `POST /token`, `{"refreshToken":"x"}` must answer Google's own `invalid_grant`,
  not `No authorisation code.`
- **`app/tests/fxWorker.test.mjs` pins the app-side arithmetic** and
  `worker/test/merge.test.mjs` the merge, including the rule that a stale tick
  never overrides a fresher value.

### Fixed bugs (keep the fixes)

- **A transfer's destination is chosen by currency first, and never lands in a
  wallet of another currency.** The form used to build its wallet list from
  *every* wallet and default the destination to the source's own wallet, and it
  computed the "missing" currency as the first *active* currency with no account,
  falling back to the selected wallet's pin. So a GBP user keeping AED and asking
  for an AED account got one created inside the **GBP** wallet — the currency came
  from the wallet, which was GBP. Now `finance.transferDestination(data, from, destCurrency, walletId?)`
  returns the wallets and accounts that can receive, both filtered to
  `destCurrency`, and both editors read it rather than re-filtering. A currency
  step precedes the wallet step, listing every currency the user keeps (source
  first). The default stays same-currency, so the ordinary transfer is unchanged.
  The wallet picker still names its currency (`currenciesIn`) in each row, which
  now always equals the chosen one — a wallet only ever offers its own currency.
- **A wallet the account needs is created with the account, not before it.**
  The dead end — a destination currency with no wallet — used to route through
  the *wallet* editor and then back to the account editor, so the user had to
  make a wallet first and come back, and abandoning it half way left a wallet
  with nothing in it. Worse, the account editor defaulted its wallet to
  `wallets[0]` when the chosen currency had no wallet, which is the *other* way an
  AED account ended up in the GBP wallet — reachable from the AED currency
  ledger's own "+ Add", not just the transfer form. Now `mutate.addAccountWithWallet`
  finds a wallet in the account's currency or creates one in the same step, so
  the wallet an account lands in is always one of its own currency. The account
  editor passes the currency and leaves the wallet unset; a "➕ New {CUR} wallet"
  option appears only when the user has none in that currency, and saving creates
  it. `AccountEditor`'s wallet no longer falls back to `wallets[0]`.
- **The transfer dead end is one step, not two.** Sending to a currency with no
  wallet offers "Add an {CUR} account", which opens the account editor with the
  currency pre-set; saving creates the wallet and the account together. There is
  no longer a separate "Create a {CUR} wallet" CTA.
- **Recording an income or expense chooses the currency first, like a transfer.**
  The transaction form listed *every* account and nothing else, so a currency the
  user keeps but has no account in could not be reached — the only way was to
  leave the sheet, open Wallets, add an account, and start again. It now has a
  currency step (every currency the user keeps, plus any an account already uses),
  the account list is filtered to the chosen currency, and an empty list offers
  "Add an {CUR} account", which opens the account editor pre-set to that currency.
  Saving creates the wallet and the account together, exactly as the transfer CTA
  does, and the account then appears as an option on the form. This is the same fix
  the transfer form got, applied to income and expenses. Nothing is created until
  the user saves.
- **Two wallets of one currency are both offered.** Because the destination is
  grouped by currency rather than assuming one wallet per currency, a second EUR
  wallet appears as its own row with its own accounts, not merged into the first.
  This was the "To wallet grouping was wrongly merging it" report.
- **A new wallet starts from a template, not a blank form.** `WalletEditor` asked
  for a name, an icon from a grid, a colour and a note before anything could be
  saved. `data/walletTemplates.ts` holds four (Everyday, Savings, Travel,
  Investments); a "Start from" row fills all four fields plus the investment flag
  in one tap, and `remainingTemplates()` hides any whose name the user already
  has. The fields stay editable afterwards, so it is a shortcut, not a mode.
- **The category picker is never empty on a first run.** `emptyData()` seeded
  `categories: []`, so the transaction sheet's Category picker was empty and every
  row fell back to ❔ "Uncategorised". `starterData()` (`logic/store.ts`) now seeds
  the core set from `data/categorySuggestions.ts` on a first run; the rest are
  offered as one-tap suggestions in Settings → Categories.
- **Settings → Categories offers suggestions.** `remainingSuggestions()` returns
  the catalogue minus the names the user already has (top-level only, so a Coffee
  *subcategory* does not hide the top-level Coffee suggestion), and each is one
  tap to add. Nothing is seeded by it — an empty ledger stays empty until tapped.
- **`text2` was unreadable on tinted surfaces.** `#667085` measured 4.36:1 on
  `accentSoft` and 4.43:1 on `surface3` — under AA for the captions and empty-state
  text that use it — and was *lighter* than `text3`, so "secondary" looked fainter
  than "tertiary". Now `#475467`, which clears 4.5:1 on every surface the app
  draws (worst case 6.73:1) and restores the text → text2 → text3 order. Verified
  by `allfold-verify`'s contrast walker: 0 failures in both themes.
- **The add-currency picker must stay open while adding.** `CurrencyScreen`'s
  picker had a single `onPress` that called `addCurrency(c)` and then `nav.back()`
  for **both** modes. In add mode one tap added one currency and closed the screen,
  so a user adding several tapped the second onto whatever was behind it and only
  the first survived a reload. Reported as "adding currencies shows them, then
  after reloading the rest disappear leaving one". Now `primary` sets and leaves;
  `add` adds and **stays**, marking the row "added" in place. If you ever unify
  these, keep the asymmetry — it is the whole bug.
- **The add button floats above the bar** (see the layout trap). It is no longer
  centred inside a notch, and the two 64px tab gutters are gone.
- **`capitalise` must be idempotent.** The text field runs it over the whole
  accumulated value on *every keystroke*, but the old rule raised the first
  *lowercase* letter (`/[a-z]/`), so each key raised a fresh one and "Investments"
  arrived as "INVESTMENTS". The rule now uppercases the first *letter*
  (`/[a-zA-Z]/`), which is a no-op once it is already capital. It lives in
  `logic/text.ts` and is unit-tested; `forms.tsx` re-exports it for the payee
  field. Anything that re-adds a `[a-z]`-only search here is the bug returning.
- **The Invest empty state offers the missing prerequisite, not a dead end.**
  "Add a holding" opened the holding editor, which refuses when there is no
  investment account ("You need an investment account first") and gives the user
  no way to act on that. `investPrerequisite(data)` (`logic/finance.ts`) returns
  `wallet` → `account` → `holding`, and the CTA pushes the matching editor with
  `new:::Investment`, pre-filling the type. On a fresh install there is not even a
  wallet, so the first tap asks for one. Unit-tested.

### An account is worth its cash *plus* its holdings — everywhere it is shown

An account's stored `balance` is its **uninvested cash**, not what it is worth.
The holdings inside it are counted from the positions, so the two are different
money and the worth is the sum. `accountValue(data, account)` in
`logic/finance.ts` is the one definition of that sum — cash plus each holding,
each holding converted from its own currency into the account's, because a GBP
account can hold a USD stock and adding the two at par is a number of no currency.

Every account row reads `accountValue`, not `balance`, and so does the account's
own screen. The bug this pins: the wallet's account rows, the currency ledger's
rows and the "Your currencies" rows all showed `balance` alone, so the demo's
Stocks & Shares account read **£412.60** in three lists while its own screen read
**£30,131.69**. It looked like a calculation error, and it was — the same account
had two values because two code paths disagreed on what an account is worth.
`accountValue` existed for exactly this and was never called. If you add a screen
that lists accounts, read `accountValue`; a bare `a.balance` there is the bug
returning. Three regression tests pin it (`finance.test.mjs`).

The same shape holds one level up. A ledger's figure and a wallet's figure are
cash plus the investments in them (`currencyTotals().value`, `walletValue()`),
and the rows beneath each must reconcile with the figure above. A plain wallet
may still hold an `Investment`-type account — the wallet's `investment` flag is
separate from an account's `type` — so `walletValue` (not the cash sum) is what
the wallet hero, its donut and its account rows all read.

### "Estimated total" is a converted estimate, not a balance

The Wallets card's "Estimated total" row shows `netWorth()`, which is
**every account's worth, each converted into the display currency** — every
account, including the ones in investment wallets, because `netWorth` sums each
account's cash (converted) plus its holdings over all accounts, and an investment
account's `balance` is its cash, not a restatement of its holdings (see the
section above). It is
deliberately not one of the ledger figures and it changes with the primary
currency, so it looks like a large odd number (`$49,044.18` for the demo data
with a USD primary). That is the number to explain when someone asks "where is
this figure coming from" — it is not a bug, it is the sum of the demo seed
converted. Two consequences worth remembering:

- the demo data ships 14 accounts across GBP/USD/EUR/NGN/JPY and 13 holdings, so
  the estimate is five figures whatever the primary is;
- the per-currency rows **reconcile with the estimate**: each row shows that
  currency's cash *plus* the investments held in it (`LedgerTotals.value`), and
  the rows are every currency an account sits in, not only the user's chosen
  ledgers. Showing cash alone (`balance`) left the rows short by the whole
  portfolio — GBP read £21,479 against a £46,856 estimate. A regression test
  ("the per-currency values sum to net worth") pins the sum.

An earlier `netWorth` excluded accounts in investment wallets, found by the
wallet's `investment` flag — **not** by an id prefix, since a wallet the user
creates has a generated id. That exclusion is gone: it dropped each investment
account's uninvested cash out of the total, the same money `accountValue` puts
back. Do not reintroduce it.

### Trade form: the amount is in the account's currency, the price is not

`TradeEditor` has three sizing fields — Amount, Quantity, Price per unit — and
`logic/orderSize.ts#resolveSize` keeps them consistent. The one non-obvious rule:
**Amount is in the account's currency, Price per unit is in the instrument's**,
and `resolveSize` takes the FX rate so that `amount = qty × price × rate`. Skip
the rate and a £200 order of a $100 share yields 2 units (£50 too much). The
rate passed is `usedRate` (the dated one when the fetch found it, else live).

`resolveSize`'s second argument is an *anchor* (`'amount' | 'qty'`), not
"last edited": the anchor is the figure the user is fixing, and correcting the
price moves the other side of it. The price is never an anchor.

The FX fee is **entered by the user**, on the *converted* amount, and is
**recorded on the trade as `fxFee`, separate from `fee`** — it moves real cash, so
it is persisted through `store.ts` (optional field; an old blob without it loads
unchanged) and shown in the holding's trade history. The trade form carries an
editable **"Your FX fee"** field, pre-filled from the user's own rate; after a
trade it offers to save that rate as the default. The default lives in `Settings`
as `fxFeeRate` (a fraction), set in Settings' **CURRENCY CONVERSION** section, and
only until the user changes it is it `DEFAULT_FX_FEE_RATE` (0.15%) — the name and
the fixed value are the app's fallback, not a broker's rate. A
`fetchPriceOn` (Twelve Data `/eod`) and `fxOn` (Frankfurter/ECB) pre-fill the
price and rate for a back-dated trade; both return undefined on a day the market
was shut and leave the user's own figures untouched.

### A pie is an investment wallet, not a separate record

A "pie" is modelled as the investment wallet the app already has:
`investment: true` makes a wallet a pie, its **Stock** holdings are the slices,
and `Holding.targetWeight` (percent, optional) is the target weight. There is
deliberately **no separate `Pie` record** — a parallel object would have to be
kept in step with the wallets, and the wallet already groups accounts and shows
one total, which is exactly what a pie is.

**A pie is a stock mix, and nothing else** (Jeremy, 2026-11-08). Only
`kind === 'Stock'` holdings are slices. The question a pie answers is "what share
of my *equities* is each company meant to be", so a target weight on an ETF, a
fund, a money-market line or a coin would say something the user did not mean.
Those sit in the wallet **beside** the pie and are not weighed. Two consequences:

- `pieSlicesForWallet` and the weight editor both go through
  `stockHoldingsForWallet`, the single definition of "what a pie is made of", so
  the screen and the editor cannot disagree.
- The mutation layer **enforces** it: `createPie` refuses a non-Stock slice and
  `setPieTargets` refuses a weight on a non-Stock holding. Weighing an ETF is not
  a silent no-op that vanishes on the next render — it is a refusal that says why.
  A ready-made template is stock-only for the same reason (`createPie` would
  otherwise reject the copy).

The wallet's own donut (`walletAllocationByKind`) still shows *every* kind, cash
included, because "what is this wallet made of" is a different question from
"what is my stock mix". Two charts, two questions — do not point one at the
other's data.

**An investment wallet is a wallet, and it is listed with the others.**
`WalletsScreen` filters nothing: an investment wallet appears in the Wallets tab
alongside the everyday and savings wallets, in its own currency's ledger, with an
`investments` tag in the subtitle. It used to be hidden there and reachable only
as a "pie" on the Invest tab, which read as though it were a different kind of
object rather than a wallet that holds investments. Its row uses `walletValue`,
not `walletTotal`: a wallet's stored balance is the *uninvested* cash, so the
balance alone would understate an investment wallet by everything in it.

`logic/pie.ts` holds the arithmetic and the vocabulary:

- **target weight** — `Holding.targetWeight`, or an even split when absent. A
  fresh pie is therefore equal-weight, and a holding added before pies existed
  needs no migration. `targetsBalanced` requires the targets to sum to 100
  (tolerance 0.01, because 33.33+33.33+33.34 floats to 99.99999999999999); an
  unbalanced pie cannot be rebalanced, so the editor must say so rather than
  normalising a figure the user set.
- **actual weight** — the stock slice's value as a share of the pie, converted
  into the *pie's* currency. Instruments may be in other currencies even though
  the wallet is single-currency, so a USD stock in a GBP pie is converted here.
- **drift** — `actual - target`, in percentage points.
- **balance score** — `10 - totalDrift/10`, clamped at 0. A perfect match is 10.

`rebalanceMoves` computes the buys and sells to return to target and is
**advisory only**: it returns a list, and nothing in it touches the dataset.
Auto-executing trades is the kind of feature where a bug spends real money, so
the app shows the moves and the user records them.

**The screens.** `PieScreen` is a pushed screen with two chips — *Overview*
(donut, balance score, rebalance list) and *Holdings* (slice, target, actual,
drift per row). `PieEditor` is the `editPie` sheet and serves both moments:
`id: 'new'` offers the templates from `data/pieTemplates.ts`, and any other id
edits that investment wallet's target weights. `InvestScreen` lists pies under
**PIES** with a "+ New pie" action, and `WalletScreen` shows an investment wallet
an **"Open as a pie"** row — the wallet and the pie are the same record, so both
doors lead to `PieScreen` for the same id.

**Manual instrument entry.** `HoldingEditor` searches the catalogue first and,
when nothing matches, offers "Enter it by hand": symbol, name, kind, sector,
quantity and prices. This is what makes the pie feature usable without the
catalogue, and it is the honest shape of a no-broker-link design — a user with
a private fund or an unlisted holding can still record it. A hand-entered
instrument has no sector unless one is typed, so it lands in
`UNCLASSIFIED_SECTOR` (see the allocation note above).

**The holding form is grouped, and the kind leads.** The editor's fields sit in
labelled blocks — `Find it` (the catalogue search), `The instrument`,
`Where it lives`, and then `The position` or `The terms` — via `FieldGroup` in
`ui/forms.tsx`. Two reasons, both from the same confusion: a dozen flat inputs
read as one undifferentiated list, and the kind is what decides the shape of the
whole form, so burying it under the name made hand-entry read as "the stock form
with an odd field in it". Kind comes **first** in the instrument block; pick a
fixed deposit and `The position`'s quantity and price give way to `The terms`'s
principal, rate and dates. The group label is a real heading (`aria-level`), so
screen readers get the same landmarks a screen gives. Contrast of the label
(`text3` on surface) is measured: 6.12:1 dark, 5.43:1 light.

**The save button gates on `picked`, not `pick`.** `pick` is the catalogue
selection and stays null on the hand-entry path, so gating on it disabled "Add
holding" for exactly the users the manual path exists for. `picked` is the
resolved instrument for either path. Caught in the browser, not by a unit test —
the mutation layer was correct all along; the sheet was the bug.

**The add sheet asks for the kind before it shows a catalogue.** The FAB's
Investment picker opens on a kind dropdown, not on the whole catalogue: a share,
a fund and a deposit are different shapes of thing, and which one is being added
is the first real choice. There is no "All kinds" option — dumping everything at
once was the wall the kind-first flow exists to avoid — and the results are
filtered to the chosen kind. The kind names come from the editor's `KIND_LABELS`
(Fund reads "Mutual fund" in both places) and the glyphs from `KIND_ICONS`, one
distinct icon per kind; a single icon for all seven made the dropdown read as two
choices. Fixed deposits and treasury bills are not quoted, so choosing one offers
"Add a fixed deposit / bill" straight away rather than an empty search box, and
routes to the editor with the kind prefilled.

**A term form takes its shape from the kind, and couples two ways.** A fixed
deposit is sold by an annual rate; a treasury bill is bought at a discount (a
price as a percent of face). So the editor shows a rate field for the deposit and
a purchase-price field for the bill, and neither for the other. The face value is
the other half of the pair, and the two are inverses: type the rate (or discount)
and the face value follows; type the face value and the rate (or discount)
follows. The side the user typed is the anchor (`tAnchor`) — the same idea as the
transfer's `arrivesTouched` — so the box they are editing is never overwritten by
the box that follows it. Both handlers must write the derived half back into its
own field (`onTermTerms` sets the face, not only the rate): writing only the
stored value left the face box looking untouched and the form worked one way.
`logic/term.ts` holds both directions
(`faceValueFromRate`/`rateFromFaceValue`, `pricePctFromFaceValue`), so the form
and the holding screen cannot disagree about the arithmetic.

**A fixed-term investment has no symbol.** A deposit or a bill is named, not
quoted, so the hand-entry form hides the Symbol field for those kinds and the
holding's symbol falls back to its name (`addHolding` already does this). The
Sector field is hidden too — a term has no slice to be filed into — and the
sheet's title says which kind is being added.

**The hand-entry form's shape is one rule, not a field-by-field guess.**
`logic/instrumentFields.ts` (`instrumentFields`) is the single answer to which
groups a kind shows: a term kind shows its terms; a fund or money-market line
earns a rate; only an equity — a Stock, an ETF and a Fund — is offered a
**Sector**, because a coin and a money-market line have no industry (their
"sector" would only restate their kind) and a term has no slice. The sizing group
(`position`) is the amount invested plus, for a unit-priced instrument, the
quantity and the two prices (`units`); a **mutual fund** is the one quoted kind
entered by the amount alone — a saver knows "I put £500 in", not how many units
it bought, so `units` is false for `Fund` and the quantity/price fields are not
asked for. The holding editor and the trade form both read it, so they cannot
drift apart about what a kind needs. A trade is a unit-price buy or sell, so its
form offers only the **quoted** kinds (`QUOTED_KINDS`) — a fixed deposit or a
bill has no unit price to trade and is not in its picker. The title names the
kind for every kind ("Add ETF", "Add money market"), upper-casing an acronym
(`kindTitleCase`). This is the answer to "the add by hand form is showing stock
entries": the leak was a Sector field shown for kinds that have no industry, and
the mutual-fund unit fields are the same leak one kind over.

**A hand-entered kind counts before the symbol does.** In hand-entry, `picked` is
null until the required fields are typed, so `activeKind` falls back to the typed
kind (`mKind`) rather than to `'Stock'` — otherwise "add a fixed deposit" opened
on the sizing fields and only became a term once a symbol was filled in.

**The holding form sizes the cost basis, not the trade.** The four boxes are
Amount invested, Quantity, Average price paid and Current price. Two facts at
once: what the position **cost** (`amount = quantity × average paid`) and what it
is **worth** (`quantity × current price`). So the pair that must agree is
amount/quantity/**average**, and the current price is independent — it never moves
the amount. `logic/orderSize.ts#resolvePosition` keeps the cost basis consistent
as the user types (the edited figure is the anchor, one other follows, a figure
with no partner is left as typed); `reconcilePosition` finishes at save, filling
what is blank. The earlier form reused the trade's `resolveSize`, which derives
the quantity from the *current* price and never fills the average, so an amount on
its own could not complete a cost basis and "Add holding" was refused with
"Enter a quantity greater than zero". That is the bug this replaces.

The save-time rules, in order, so the outcome is never ambiguous: (1) quantity and
average both given; (2) amount and quantity → average = amount / quantity;
(3) amount and average → quantity = amount / average; (4) amount and current price
→ bought at today's price; (5) **amount alone → one unit whose price is the
amount** (there is no way to split an amount into units without a price, and
inventing a share count would be a fiction — one unit that cost the amount keeps
the cost basis exact, the same shape a fixed-term investment is stored in);
(6) quantity and current price → average = the price. A blank current price falls
back to the average, so a fresh position shows no invented gain. Anything less than
an amount, or a quantity and a price, is refused by name.

### A term can be broken early, and the penalty comes out of the interest

A fixed deposit and a treasury bill run for a fixed span, and a saver may need
the money sooner. `withdrawTerm(d, id, date, penaltyPct)` (`logic/mutate.ts`) is
the early exit; `redeemTerm` remains the matured one, and the two must not be
merged — a matured term pays its whole face value, an early one pays only what it
has earned so far.

- **The arithmetic is `withdrawSplit` (`logic/mature.ts`).** `held` is the
  interest accrued to the withdrawal day, less anything the automatic poster has
  already credited to cash (that money has left the term, so it can be neither
  paid twice nor penalised). The penalty is a percentage of `held`, settled to the
  penny, and it **can never reach the principal** — the principal is the user's
  own money, so a charge that ate into it would be a loss, not a fee, and the
  screen offers no such thing. A 100% penalty returns exactly the principal.
- **The interest and the penalty are two entries, not one netted figure.** The
  interest earned is booked in full (`auto: withdrawal:<id>`, the Interest
  category); the charge is its own negative entry (`withdrawal:<id>:penalty`,
  under **Investment Fees** where the ledger has it, else any fees category, else
  the interest one). A ledger that showed only the difference could not say what
  the exit cost. A 100% penalty therefore books two entries that cancel. The
  account still takes principal + net interest.
- **The term is closed by `redeemed`, and the penalty is stored on it**
  (`Term.penalty`, minor units as `penaltyMinor`). Its presence is what tells
  `ClosedTermCard` to say **WITHDRAWN EARLY** and name what the exit cost,
  instead of the plain REDEEMED. The field is optional and absent on a term that
  ran to maturity, so an old blob still loads and round-trips byte for byte.
- **It refuses a matured term** ("cash it out instead"), a day before the start,
  a day after the end, a second withdrawal (`termFor` already refuses a closed
  term), and a penalty outside 0–100. `fieldError.ts` maps the penalty refusal to
  its own `penalty` field, so the box is marked rather than a sentence shown at
  the foot.
- **The UI is `WithdrawCard` on `HoldingScreen`, and it is two steps.** A red
  outline *Withdraw* button opens the question — *Is there a penalty?* No/Yes,
  then a `%` when Yes — and only **Withdraw now** (filled red) moves money. It
  shows *Pays back* — what actually lands in the account — over a receipt line
  (`$4,900.00 your money · $72.83 interest`) and, when a penalty is charged, a
  second line (`− $14.57 penalty`, in the loss colour) so the headline is visibly
  that subtraction. Netting the penalty into the interest hid the charge: the
  figure moved and nothing said why. The card appears while the term is running only. Its
  block spacing is the rollover form's (`s.rolloverBody`): a label carrying
  `blockLabel`'s -8 margin needs that 18px gap around it, or the chips land on
  top of it.
- **A penalty is a real loss.** Net worth falls by exactly the penalty; with no
  penalty the cash simply replaces the holding and net worth is unchanged. Both
  are tested.

### A matured term is redeemed or rolled over, and only the interest is income

A fixed deposit or treasury bill reaches its maturity date and the money has to
go somewhere. `logic/mature.ts` holds the two answers:

- **Redeem** — `redeemSplit` divides the face value into the **principal** and
  the **interest**. The face value lands in the account's cash, but only the
  interest is booked as an income transaction. The principal is the user's own
  money that went into the term and came back out; booking the whole face value
  would report a £10,450 gain on a £10,000 deposit. This is the one figure a
  maturity screen can get wrong in a way that silently misreports a year.
- **The principal is a movement, and it is in the ledger — marked `internal`.**
  Booking only the interest left the account's balance jumping £10,000 with
  nothing explaining it, which read as a bug ("I don't see the withdrawal for
  the FD"). So `redeemTerm` and `withdrawTerm` book a second entry for the
  principal: payee "Cashed out — …" (or "Withdrawn — …"), filed under
  **Investments**, with `Transaction.internal: true`. **The verb leads**, because
  a row's label is one truncated line: "91 day Fixed deposit — cashed out" cut at
  "…deposit", so the principal and the interest rows read alike. The interest row
  of the same movement is "Interest · …" and the penalty "Penalty · …", the same
  shape the app's posted interest already uses. That flag means *money
  moved between the user's own pots*: the row is drawn in the account's list, in
  plain ink rather than the green that means income, and it is **excluded from
  every income and spending figure** — `totalsByCurrency`, `monthlyTrend` and
  `spendByCat` skip it. Two entries, and they add up to exactly what the balance
  moved. Do not "simplify" this back to one entry: without the principal the
  ledger cannot explain the balance, and with it counted as income the month
  reports a gain that never happened. Any new sum over `transactions` must skip
  `internal`.
- **Roll over** — `rolloverTerm` builds the successor. `principal+interest`
  compounds everything into it; `principal` pays the interest out first and
  carries the principal. A term that lost money has negative interest, so the
  payout is floored at zero and the principal is the face value — a rollover
  cannot conjure a loss back.

**The demo ships both endings, so neither has to be performed to be seen.**
`h19` (91 day Fixed deposit, `a_stocks`) is `redeemed` on its maturity — two rows,
no penalty. `h20` (182 day Fixed deposit, `a_us`) is `redeemed` three weeks early
with a 3% charge on the deposit — $90 against the $86.26 it earned, so the demo
shows the case where the charge is larger than the interest and the money that
comes back is below what went in. Three rows, and `term.penalty` set so its page
reads "WITHDRAWN EARLY … after a $90.00 penalty". Both are dated the day before
`DEMO_TODAY` and sit **first** in `TRANSACTIONS`, because an account's list is in
array order and a real redemption prepends; a redemption dated months back was a
screen of scrolling away, and the example exists to be seen. `h20`'s three figures
come from `withdrawSplit` at module load, never typed. `h16` stays the
matured-and-unredeemed one: the demo shows the question as well as both answers.
Their money is in the accounts' cash already, so nothing in the totals moves.

**A charge is stated three ways, and the app takes all three.**
`withdrawSplit` takes a `Penalty` (`{ base, value }`, `logic/mature.ts`) and a bare
number still means `{ base: 'deposit' }`, so every stored term and caller keeps
working:

- `deposit` — `principal × pct / 100`. A fee on the money the bank was holding, so
  an early exit can return less than went in.
- `interest` — `held × pct / 100`. Days of interest, capped at the interest earned
  by the 100% ceiling, so capital is never touched.
- `amount` — the fee as money, the figure a statement prints, capped at the money
  being given back.

The withdraw form is the same question in three chips — `% of money`,
`% of interest`, `Amount` — and the chips use the same two words as the split line
under them ("your money", "interest"), so the base and the receipt cannot drift.
One light line above them names the thing and the three shapes — "Early
withdrawal penalty — money, interest, or amount." — because three
own ask the user to guess which one their bank means; the owner asked for that
line, so it stays. The amount mode is the only one that formats as money.

**Why all three:** the countries disagree, and the app is for anyone. Ghana charges
a share of the **deposit**, and it can take capital. That is the Ghanaian shape, checked against published terms rather than
assumed: term deposits there pay interest **upfront (discounted) or at maturity**
(GCB: "the principal and the interest are paid … at the end of the agreed fixed
term"; "can be discounted (interest paid upfront)"; Republic Bank: "interest
payable either upfront or back end of maturity"; FirstBank: "interest earned is
paid at maturity"), so there is no pot of earned interest sitting in the term for
a charge to come out of. First National Bank's published rules say it outright:
"an early withdrawal will attract penalty fees … **These penalty fees may reduce
your capital amount.**" Bank of Ghana's *Exposure Draft Guidelines on the
Management and Measurement of Interest Rate Risk in the Banking Book* (Feb 2026)
§30(b) sizes it the same way — "a significant penalty that at least compensates
for the loss of interest between the date of withdrawal and the contractual
maturity date and the economic cost of breaking the contract" — which is
routinely more than the term has earned. So the interest is still paid in full as
its own income entry, the charge is its own negative entry, and the two together
are what lands in the account. The rate is capped at 100% of the deposit, because
a fee cannot take more than was there.

The US and the UK are the other two shapes, both read from published terms (Dec
2026): a US certificate of deposit is charged in **days of interest** — Chase 90
days under 6 months, 180 days from 6 to under 24 months, 365 beyond — and Chase's
own wording caps it at "the total amount of interest earned during the current
term", so the deposit comes back whole; the IRS reports it separately in Box 2 of
a 1099-INT and it is deductible, which is exactly why the charge is its own row
and not netted into the interest. Regulation D (12 CFR 204.2(i)) sets only a floor
— seven days' simple interest for a withdrawal in the first six days. In the UK
the fixed-rate bond usually **cannot be closed at all** (NS&I: "cannot be cashed
in until the end of the term"; Barclays: "only … in exceptional circumstances"),
and where it can, the fee is either the interest earned capped at 90 days (HSBC:
"the interest earned on the account, or up to 90 days' interest — whichever is
lower") or a flat figure. A bank's cap is applied on its statement, so the app
records what was actually taken — it does not re-derive the cap.

The demo carries one example of each, all computed with `withdrawSplit` at module
load: `h20` a share of the money (and interest taken back), `h21` a share of the
interest (the whole interest, deposit whole), `h22` a flat fee.

**Every money figure takes `moneyInk(amount, palette)`.** Money in is the gain
colour, money out the loss one, in every list — the account, the currency ledger
and Insight. A term's principal coming back used to take the plain ink in the
account list ("a movement between the user's own pots"), while the currency ledger
painted the same entry green: one figure, two colours, depending on which list you
read it in, which the owner reported as a figure that did not follow the colour
system. `internal` still keeps that principal out of the income and spending
totals — that is arithmetic, not ink — so do not re-use it to change a colour.

**A closed term is a record, and its page says what came back.**
`termCashBack` (`logic/mature.ts`) is principal + interest earned at the closing
day − the charge, so a term broken early reads `$3,069.01` and "Withdrawn early ·
$86.26 of $100.00 interest", not the `$3,100` face value the account never
received. Its figures are measured to `term.redeemed`, not to today, and the
"Interest this year" row is the term's own accrual — going through the interest
plan's helper read `0.00` for a term with no annual rate stored. `AccountScreen`
says "Withdrawn" or "Redeemed" by comparing the two dates.

**A closed term is history, not a position.** The term stores `redeemed` (a date)
or `rolledInto` (the successor's id) and `countedHoldings` drops it. Without that
guard the closed holding and the cash it became would both count, and net worth
would gain the face value out of nothing. Four tests fail if the guard is
removed; do not "fix" a total by reading `data.holdings` directly.

**The successor starts on the old term's maturity, and the user picks only its
end.** A rollover used to start on a date the user chose ("the day it happened"),
which put two date pickers on one term — a start and an end — with nothing on
screen saying which was which. The day the old term matured is the day the money
was free to renew and the only start the app has evidence for, so it is fixed and
the form asks one question: the new term's maturity (a 91/182/365 chip, or
Another date). The date picker that remains belongs to the cash-out path alone,
where the day the money came back is a real fact, and is labelled "THE DAY THE
MONEY CAME BACK". Consequence to keep in mind: a user who acts weeks after
maturity now has the new term credited from the maturity date — the app assumes
the money renewed on time rather than sitting idle.

**A term with posting on has already paid some of its interest, so its value is
net of that.** `autoPost` credits the interest to cash as it accrues. The term
is therefore worth its accrued figure *minus* what has been posted, or the
account reads high by every penny already in cash — the same gain counted twice,
once inside the holding and once in the balance. `holdingPrice` nets it off and
`redeemSplit`/`rolloverTerm` take the same `paid` figure, so `posted + redeemed`
always sums to the face value. Monthly posting rounds to the penny and can
overshoot by a couple of pence, so redemption books the difference — a small
negative income entry is correct, not a bug.

**A term cannot be redeemed or rolled before it matures.** The card only appears
once the date has passed, but the mutation is the guard: an early redemption
credits interest the term has not earned. Both mutations check the date they are
given, so the rule holds even when the screen is not the caller.

**The redemption date defaults to the maturity date, not today.** For a term left
unrecorded that is the day the money actually came back; defaulting to today
books a year's interest in the month the user got round to it.

**Anniversaries are calendar years, not +365 days.** `addYears` keeps the day of
the month and clamps 29 February to the 28th, so a 1 March deposit rolls to
1 March and a leap-day deposit does not drift.

**A rollover chip is a day count, and the term's own length sits in its sorted
place.** The lengths are days because the interest is worked out in days, so a
chip that said "1 year" would name a different figure from the 365 the money is
calculated on. `rolloverChoices(oldLength)` returns 91/182/365 plus the term's own
length when it is not one of them, **sorted ascending** — a 273-day deposit reads
91 · 182 · 273 · 365, not 273 · 91 · 182 · 365 (the old row put the odd one on the
front and it read as a mistake). A length that is already a chip gets no second
one. The row depends only on the term being rolled over: tapping a chip picks the
*new* term's length and never changes the row.

**Three bases, because a saver may want the gain and not the deposit.**
`RolloverBasis` is `principal+interest` (all of it compounds), `principal` (the
user's own money rolls, the interest is paid out) and `interest` (the gain rolls,
the principal comes back to the account). Every basis keeps
`payout + principal = faceValue - paid`, so a rollover never moves net worth. A
term that earned nothing has no gain to roll, and the mutation refuses it by name
rather than rolling zero.

**The demo names every term by its length in days**, through the same
`termDaysName` a rollover uses. "1-year Fixed Deposit" and "6-month Treasury
Bill" were the only two named in months, and the matured one was named
"Maturing Fixed Deposit" — a state, not a product — so the Invest list showed two
naming schemes at once and two deposits that looked like one.

The UI is `MaturityCard` on `HoldingScreen`, which appears only once the term has
matured and asks before acting — both actions move real cash. `AccountScreen`
lists closed terms under **MATURED** with the word "Closed" where the amount
would be, because the money is already counted elsewhere. `splitClosedHoldings`
(`finance.ts`) is the one split, so the list and the totals cannot disagree. A
matured term also raises a `maturity` notice (`logic/notify.ts`), riding the
planned-payments switch; its key carries the maturity date, so it is announced
once and not every day it waits.

### A planned payment repeats, and its history does not move

`Planned` used to carry a `freq` nothing acted on. It now repeats, and the rules
live in `logic/planned.ts` (pure, tested) rather than in a screen:

- **`next` is the oldest open occurrence, not "the next one".** Every occurrence
  after it up to today is overdue, so three forgotten months are three rows and
  confirming one leaves two. Settling advances `next` by one period **from the
  occurrence's own date**, never from today, or a plan paid late drifts further
  behind every month. `plannedOpen` / `plannedNextDue` are the whole arithmetic;
  a forecast, a reminder and a list all read them, so they cannot disagree.
- **An amount change applies forward only, and the first one writes a baseline.**
  `amountChanges` is dated, and the first edit also stores what the figure was
  before it (`on: '0000-01-01'`) — without that, every occurrence older than the
  change would read at the new amount, which is the history the field exists to
  protect. A settled occurrence also carries its own `amount`, so raising the
  rent cannot restate a month already paid, and a month postponed across a change
  carries the figure it was due at.
- **Confirming posts the money on the day it was due**, at that day's amount, and
  moves the balance through `addTransaction` — not by editing `next` alone.
  Paying early is the same act done sooner, so a plan with nothing overdue
  confirms its next occurrence rather than refusing.
- **A transfer plan moves both legs** (`kind: 'transfer'`, `accountId` →
  `toAccountId`) and is neither income nor spending, so it stays out of the
  cash-flow totals. **Cross-currency is allowed** and the arriving figure is the
  user's: it is pre-filled at the live rate on the page and stored as the fact,
  exactly as the transfer form stores its achieved `rate`. `confirmPlanned`
  refuses to guess it.
- **Dismiss closes an occurrence without recording anything**; `all` closes every
  overdue one and resumes at the first date that is not overdue. **Postpone folds
  the oldest occurrence into the next date the plan already falls on** and keeps
  its amount — it is not a date picker, because sending one month elsewhere would
  leave a gap in the schedule.
- **The page is a pushed route** (`plannedPayment`, `PlannedPaymentScreen`). The
  Budgets rows and a notification tap open it. Its `⋯` menu sits on the hero, not
  in the app bar: `Root` owns the one `AppBar` and a pushed screen cannot add to
  it. The glyph is drawn (three dots) because the icon set's `more` is a grid of
  tiles, which reads as "more sections".
- **An overdue plan still reaches the forecast and the OS.** `plannedFor` /
  `plannedLater` compare `plannedNextDue`, not `next`; a reminder is scheduled for
  the first date that is not already overdue; and a plan with anything owed
  raises one overdue notice keyed by the oldest date, so it is announced once per
  month rather than every day.

### A planned payment is drawn as a rail, and its design is a mockup on disk

The plan page follows `app/mockups/planned.html` — ten frames covering the page,
the `⋯` menu, a transfer plan and the editor. **The mockup is a repo file on
purpose**: it was built in a session and deleted at the end of it, and the page
then drifted into a plain list that had none of the design (no dots, no
amount-change stop, no "raised from", no pinned Confirm). Compare against it
before changing the page.

- **The rail is the page.** One stop per date — confirmed (green dot), late (red),
  next (blue ring), dismissed (grey, struck through, `Skipped` tag), amount
  changed (amber) — joined by a vertical rule, oldest first, each carrying the
  amount **that date was due at**. `amountChanges` is bookkeeping from the
  beginning (`BASELINE_DAY`); `amountChangesSince` is what a screen may draw, and
  `previousAmount` is the hero's "raised from" figure.
- **Every figure is a magnitude, shortened to its room, and coloured by
  direction.** A plan stores its direction in `kind`, so a stored amount may be
  negative; printing `-£1,450.00` beside "Confirmed" reads as money going the
  wrong way, so `Math.abs` at the point of display and `figure(v, cur, room)` —
  never `fmt`, which cannot shorten. The colour is `moneyInk`'s: money in the
  gain colour, money out the loss one, the same rule the Budgets list follows.
  **A late stop is the one exception** — red whatever its direction, because "this
  is overdue" is the louder fact — and a **skipped** stop is neutral grey, struck
  through, never red. The amber "amount changed" dot is the palette's `warn`, not
  a literal, so it follows the theme like everything else.
- **Confirm is pinned to the foot of the screen**, above the tab bar, and the
  floating `+` is hidden there (`TabBar`'s `hideAdd`, set from `Root` for this
  route only): it sat on top of the rail's last row, and a second "record
  something" button beside a Confirm is two answers to one question.
- **The page is titled with the plan's name** ("Rent — Flat 12"), read in `Root`
  from the data; every other pushed screen uses its static `PUSHED_TITLES` key.
- **A `DateField` shows the date the way it is spoken** (`1 Jan 2027`), not the
  ISO string it stores — `prettyDay` in the trigger, one place for every picker
  in the app.

### A budget can be paused, and a pause is a span with two ends

A paused budget is one the user has stepped away from: it keeps its limit, its
spend and its history, but it is **not being tracked**, so it is out of the
Budgets tab's totals and it raises no amber or red notice. A cap nobody is
measuring themselves against cannot be one they are failing to meet.

- **The record is spans, not a flag.** `Budget.pausedAt` is the day it was paused
  (absent while running) and `Budget.pauses` is every span it has had, oldest
  first — the last one open while paused. A boolean could say *that* a budget was
  paused and never *when*, which is the only thing anyone asks afterwards.
  `logic/budgetPause.ts` reads it (`pauseSpans`, `prettyDay`): an open span is
  measured to today rather than left blank or read as zero, and the list comes
  back newest-first because the recent pause is the one being asked about.
- **`pauseBudget` / `resumeBudget` are the guards.** Pausing twice is refused (two
  open spans would leave the first open for ever, because a resume closes only the
  last), resuming what is not paused is refused, and a resume earlier than its
  pause is pinned to the pause so a span can never be negative. Resuming *removes*
  `pausedAt` rather than setting it `undefined` — the store writes only keys that
  are present, and an `undefined` would fail the byte-for-byte round trip.
- **The day comes from `ymd(data.today)` in `AppState`**, not from the mutation's
  argument, exactly as every other dated mutation does; `today` lives on `data`,
  not on the `LoadedData` the `apply` helper hands the mutation.
- **The row is a plain `Card` with a pressable body and a pressable footer**, never
  a pressable card containing pressable actions: on the web a tap on "Pause" would
  bubble to the card and open the budget editor at the same time. The footer strip
  carries `Pause`/`Resume` on the left and, once a budget has any history, the
  link on the right — `Paused · see history` while paused, `Pause history` after
  a resume, so the record stays reachable in both states.
- **The history is a pushed screen**, `BudgetPausesScreen` (route `budgetPauses`),
  not an inline section: a section opening inside a row would push the rest of
  the tab down for something read occasionally. It is the hero and the list and nothing
  else — the paragraph explaining what pausing does was removed, and the way back
  is the app bar's own arrow. Its content needs `paddingHorizontal: metric.pad`
  like every other screen: without it the cards run edge to edge, which is what a
  missing inset looks like on a pushed screen.
- **A paused row still shows its figures**, dimmed, with "paused" where "left"
  would be: the limit and the spend are facts, and hiding them would make a paused
  budget look like one that had been deleted.
- The demo ships **Shopping** paused, with one closed span behind it, so a fresh
  install shows both halves — a paused row with its link, and a history that has
  something in it. A seed with nothing paused leaves the history screen
  unreachable except by pausing first.

### A goal can be paused too, and it is the same record

A paused goal is one the user has stopped chasing: it keeps its target, its date
and every top-up, but it stops asking for a monthly figure and raises no
"you missed a month" or "due" notice. The pause is the *same* shape as a budget's
(`Pause` in `types.ts`, `Goal.pausedAt` + `Goal.pauses`), read by the same
`pauseSpans`, and guarded by `pauseGoal` / `resumeGoal` in `mutate.ts` with the
same three rules: no second pause while one is open, no resume of what is not
paused, and a resume earlier than its pause pinned to the pause.

- **The history screen is shared.** `screens/PauseHistoryScreen.tsx` exports
  `BudgetPausesScreen` (route `budgetPauses`) and `GoalPausesScreen` (route
  `goalPauses`) over one body, so a span reads the same for both. Do not fork a
  second history screen.
- **A goal is a card with a footer, like a budget row.** The goals list was one
  `Card` of `Row`s; it is now one card per goal with a pressable body and a
  pressable footer (`Pause`/`Resume` on the left, the history link on the right),
  because a goal carries the same two actions a budget does. The pressable-inside-
  pressable rule is the same: never a pressable card containing pressable actions.
- **A paused goal still shows its bar and its figures**, dimmed, with the bar in
  `text3`: what is saved is a fact, and hiding it would make a paused goal look
  deleted. What changes is the monthly figure — `Paused` in its place on the goal
  screen — and `describeGoalDue`, which says `Paused since 2 Nov 2026` instead of
  counting down to a date nobody is aiming at.
- **The store writes the pause keys only when present**, so a goal that was never
  paused round-trips byte for byte, exactly as a budget does.

### A shared goal: a pause belongs to a person, never to the goal

Two people saving toward one goal. The model is `Goal.shared`
(`GoalShared` in `types.ts`): a list of `GoalPerson`, plus **your own** monthly
amount and pause day. The owner is not in the list — the owner is you, the person
holding the device — so `people` holds only the others.

- **A pause is `GoalPerson.pausedAt` for them and `shared.mePausedAt` for you.**
  It is never `Goal.pausedAt`, which is why pausing your side cannot close the
  goal, move the target or touch the other person's plan: it never touches the
  goal. `goalProgress().paused` reads the person for a shared goal and the goal
  for a personal one, so every existing screen (the Budgets row, the monthly
  ask, the notices) follows the right one without knowing about sharing.
  `pauseGoal`/`resumeGoal` stay for personal goals; `pauseMySide`/`resumeMySide`
  write the person's, and **the row's own Pause button routes to your side on a
  shared goal** — routing it to the goal would close it for both people.
- **Each person sets their own monthly amount, and the editor only asks for
  yours.** `shared.meMonthly` is yours, `GoalPerson.monthly` is theirs, and
  `setMyMonthly` is the only writer of yours. There is deliberately no mutation
  that sets somebody else's: one person promising another's money is not a thing
  the app should be able to record. The goal editor therefore has a name field per
  person and **no amount field for them** — their row reads "They set their own
  monthly amount", and the card says "Sets their own amount" until they have. Do
  not add an input back: it was there, and the product owner's correction was that
  the other party specifies what they add.
  Zero and absent both mean "not said", so the key is dropped rather than stored
  as a figure of nothing. `committedMonthly` adds up only the people still
  saving — a paused or departed person commits nothing, and counting them would
  promise money nobody is putting in.
- **The card is the design's split band, not a ring.** `design/shared-goal/`
  draws five directions and settles on the split band: the combined figure leads,
  one bar beneath it is divided between the people, and a row per person carries
  their total, their share and their monthly amount. A **ring was built first and
  replaced** — the design's own note says why: in an arc a pause is only a colour,
  and in the band it is a segment that visibly stops. `GoalRing.tsx` is gone;
  `ui/GoalBand.tsx` draws the bar and `GoalScreen`'s `SharedCard` is the whole
  card (title + `Shared · N` chip, avatars, big figure, band, legend, person rows,
  the pause note, `Add to this goal` / `Resume my side`). For a shared goal the
  card **replaces the blue hero** — two big figures for one goal is the thing the
  design exists to avoid.
- **Money already in stays counted.** `goalSlices` gives every person their
  amount and share whether they are saving, paused or gone. A **paused** segment
  is drawn in the app's pause colour (amber, faded) rather than a faded version of
  their own: on a bar of several segments a pale identity colour reads as somebody
  else's active colour, while amber is what every other paused thing in the app
  uses and the legend beside it still names the person. A person who **left**
  keeps their own colour, deeply faded — their money is still theirs and nothing
  is stopping any more.
- **The band's arithmetic is `logic/sharedGoal.ts`, not the screen.**
  `bandFractions` divides by `max(target, saved)`: once a goal is over-saved,
  segments against the target alone sum past a full bar and the last one is
  clipped, so the bar would misreport the split. A personal goal keeps its plain
  bar — a band of one segment says nothing a bar does not.
- **The list row reads `Shared · 2 · £2,100 to go`**, the design's wording, with
  the split on the card behind it; `peopleCount` is the one counter (you
  included, a person who left excluded).
- **A goal's actions live in its menu, not at the foot of the screen.** The `⋯`
  at the top-right of the screen's first block (the hero on a personal goal, the
  split-band card on a shared one) opens `GoalMenu`: **Edit goal**, **Pause this
  goal** / **Pause my side** (or their Resume), and **Pause history** when there
  is any. It replaced a pencil icon and a `Pause` card at the bottom — two doors
  to the same mutations, and a footer made a state of the goal look like an
  action on it. The design's other two rows are deliberately absent because the
  app cannot do them: an invite needs a server, and *leaving* is modelled for the
  people on a shared goal, not for you. A row that cannot act is worse than a
  missing one.
- **Leaving is not pausing, and both are per person.** A pause says "not this
  month" and is reversible; leaving says "I am out". `GoalShared.meLeftAt` is
  yours, `GoalPerson.leftAt` is theirs, and neither ever touches `Goal.pausedAt`.
  The money is the same rule for both: it stays counted, and no mutation here
  subtracts it — the only way to take money out of a goal is to delete the top-up.
  `leaveGoal` clears your pause and closes the open span, or the goal would report
  someone as both out and resting; `rejoinGoal` restores your place and leaves the
  monthly figure you set alone. `peopleCount`/`stillSaving` stop counting a leaver,
  so the chip drops from `Shared · 2` to `Shared · 1`, and `peopleLine` says "You
  alone now" rather than "Nobody has joined yet" — the second reads as if they
  were never there. Three sentences, three jobs: `myLeaveSentence` (you left),
  `leaveSentence` (someone else did, and it ends "the goal is yours alone to
  finish" when you are the last one), `pauseSentence` (someone paused).
- **The design's invite link and join screen are not built and cannot be without a
  server.** `flow.html` frames 3 and 4 show `allfold.app/join/7K3Q-2M9` and a
  "Jeremy invited you" screen. A link can carry a goal's *description* into
  someone else's install, but their contributions can never come back, and a
  shared goal that cannot see the other person's money is not shared. So sharing
  is set up in the editor by naming the people, and the menu's "Invite someone
  else" is that same editor — not a link.
- **A personal goal is one panel.** The bar, the due line and the monthly ask
  used to sit in a second card below the hero, which put one goal's progress in
  two places. They are inside the hero now, drawn in the panel's own inks
  (`HERO_TRACK`/`HERO_DONE`/`HERO_FADE`) because the theme's colours are chosen
  for a light ground — `Progress` takes a `track` for exactly this. A **shared**
  goal keeps its second card: that one carries the combined monthly ask and the
  shortfall between you, which the card above it does not.
- **A contribution says whose it is.** `GoalContribution.by` is a `GoalPerson.id`,
  absent for yours, so every top-up written before sharing existed is yours and
  loads unchanged. A shared goal's top-up list names the person.
- **You make one from the goal editor, and there is no invite yet.** `addGoal` /
  `editGoal` take an optional `shared` (`GoalSharedInput`): the people, your
  monthly amount, your pause day. A blank row is not a person, so removing them
  all turns the goal personal again, and nobody named stores no `shared` key at
  all. `sharedFields` is the one cleaner — it refuses two people of the same name
  on one goal (the legend would be unreadable), drops a zero monthly rather than
  storing a figure of nothing, and keeps each person's `id` so their top-ups keep
  pointing at them. There is no server, so adding Ada is the owner writing down
  who is saving with them and her paused switch is the owner recording that she
  stopped — the same manual-entry rule the rest of the app follows.
- **An edit carries the pause forward, in both places.** `editGoal` rebuilds the
  goal from its fields, so `pauses`, `pausedAt` and `shared.mePausedAt` must be
  copied back or correcting a target silently resumes everyone. And when a goal
  paused as a personal one becomes shared, `pausedAt` **moves** to
  `shared.mePausedAt` rather than being dropped: your pause is still yours.
- **The demo ships both states**, because one seed cannot show them at once:
  `g1` (Japan 2027) has the other person paused, `g3` (New laptop) has both sides
  saving and is already met. Their figures are sums of the contributions, as every
  demo goal's are — change one and the finance tests move.

### A debt is a goal with terms on it

A debt is the mirror of a savings goal and is stored as one: `Goal.target` is
what is owed, `Goal.due` is the day the user wants it clear, and `Goal.debt`
carries the terms — the rate, its type, how often the interest is added, the
payment the user plans and its frequency. There is **no separate Debt record**,
for the same reason a pie is an investment wallet: a parallel object would have
to be kept in step with the goals it sits beside, and the goals list already has
the pause, the history and the delete.

- **The balance is derived, never stored.** `logic/debt.ts#debtOf` walks the debt
  from `created` to a given day, applying every payment and every interest
  addition in date order, so the figure on screen is always the record
  recomputed rather than a number a mutation had to remember to move.
- **A payment is a transaction.** `recordDebtPayment` books an expense in the
  account the money left, carrying `debtId`, and refuses a payment from an
  account in another currency, more than the debt owes, or on a paused debt.
  One record means the cash and the balance cannot drift, and deleting the entry
  in the account puts the money back on the debt.
- **Interest is added, not charged continuously.** The user says how often it
  lands; between additions it accrues and the card shows it, and at each
  boundary it is folded in so the next stretch earns on the larger figure. A rate
  labelled **Simple** never folds in — the label is a promise, the same rule a
  fund's rate type follows (`periodInterest` uses `compoundOver`'s convention).
- **The curve draws a plan only when the plan is being kept.** Projected payments
  are drawn for a debt with a plan *and* at least one recorded payment; a debt
  nobody has touched keeps climbing with the interest instead, which is what a
  forgotten debt looks like. A series that never leaves its own value (no
  interest, no payments) draws no chart at all — a straight rule says nothing.
  The line's colour is its direction: falling is green, climbing is red.
- **A paused debt is not being tracked**, so the next interest and the next
  payment go with the pause (the same rule a paused budget and a paused goal
  follow), and its notices stop. A cleared debt keeps its page, its figures and
  its curve, and loses only the two dates and the pay button.
- **Debt notices ride the goal switch.** `debtNotices` raises a missed scheduled
  payment (keyed by the date it was due, so each is announced once), the user's
  own date arriving, and — handed to the OS ahead of time — the next interest
  addition and that date, so they arrive with the app shut. Settings shows one
  Notifications switch, so there is no second toggle to add.
- **The editor asks "Does it gain interest?" as chips**, because a zero rate and
  "no interest" are the same fact and a rate box that may be left empty is the
  ambiguity. Answering No hides the rate and the period, so a debt with no
  interest cannot be half-entered. The period is chips (7/14/30/90 days) plus
  **Other**, which swaps in the number field — one control, two shapes. The
  clear-by date opens a year out: the wheel only commits when it is turned, and
  an empty date is the one thing that stops the form saving.
- **The screens**: `screens/DebtScreen.tsx` (route `debt` — hero, curve, the two
  dates, record/pause/edit/delete), `screens/DebtEditor.tsx` (modal `editDebt`),
  `screens/DebtPaymentSheet.tsx` (modal `debtPayment`, showing what the interest
  has come to and the balance afterwards), and a **Debts** section under the
  goals list on `GoalsScreen` — a debt is money owed, not money saved, so it is
  never mixed into the savings rows.
- **The demo ships three**, so a fresh install shows every state: `d1` Credit
  card paid on plan, `d2` Store card with nothing ever paid, `d3` Overdraft
  cleared. Their payments are transactions in `DEBT_PAYMENTS`, and `ACCOUNTS`
  is short by what they paid — a balance that ignored the entries would not add
  up.

### A currency card on Budgets is a filter, not just a figure

The `OWED TO YOU · GBP` / `YOU OWE · GBP` cards above each invoice list are
`Pressable`s: tapping one shows only that currency's rows in **its own section**,
and tapping it again (or the `Show all` link above the list) clears it. There is
no sentence above the list saying which currency is on — the highlighted card
says it, and a line repeating it is the sub-text the product owner asked to be
removed.

- **One filter per section, never one shared.** Filtering what you are owed must
  not hide a bill you owe — the two lists are separate answers and the app never
  nets them.
- **The filter is derived from the data, not stored as state that can go stale.**
  `owedFilter` is `owedOnly` **only while that code is still in `owedIn`**, so a
  currency whose last invoice settled or was deleted stops filtering instead of
  emptying a list for a currency that is no longer there. Do not replace this
  with an effect that clears state.
- **The card's accessible name stays put** and `accessibilityState.selected`
  carries the state. A toggle whose name changes on every tap is announced twice
  and collides with the `Show all` link (two controls, one name).
- **The pill keeps a 1.5px transparent border at rest** so selecting one does not
  resize the row; the selected state is the accent border and the accent label.
- **The list renders the filtered view** (`owedShown`, `owedSettledShown`,
  `payableShown`, `payableSettledShown`), and `tests/listCaps.test.mjs` asserts
  the cap against *those* names — asserting the unfiltered ones would pass while
  the list on screen was something else.

### A sentence under a control is the light face

The line under `WHAT ROLLS OVER` ("The interest — £336.58 — is paid to your
account.") is a sentence, not a figure, so it takes `noteLine`
(`Satoshi_400Regular` at the help-line size) like the term summary under the next
block — not `pctline`, which is the bold voice for a figure that matters. The
same rule covers the term page's stat rows: they carry no grey hints at all,
because a hint under every label turned seven figures into fourteen lines and
made the numbers the quiet half of the card.

### The new-rate box: one light line above it, and the figure in it

`THE NEW RATE` was a heading; it is now the line `Enter a new rate or use the old
rate`, sitting **above** the field, because that is the question the field asks
and a heading only named it. The placeholder then carries just the figure
(`4.50`). There is nothing below the field: a second line saying the new rate is
forward-only was tried and removed, because it restated what "new term" already
means and made one input carry three paragraphs of copy.

Both notes in that block — the `Renews for 273 days, from … to …` summary and the
instruction — use `s.noteLine`: the app's lightest face (`Satoshi_400Regular`) at
the help-line size. They are notes under a control, so they sit beneath the chips
and the field rather than competing with them; `pctline` is the bold voice, and
it is for a figure that matters, not for a sentence. Do not reach for `pctline`
because a line is important — the weight is a hierarchy, not an emphasis knob.

`TextField` takes an optional `accessibilityLabel` for exactly this shape — a
field whose label is its own line of text rather than a `Field` — without it a
screen reader reads the placeholder, which is an example value and not a name.

### Sync — the client and the server are built; a deployment is not

- **The seam is three files, and the split matters.** `logic/sync.ts` is the
  protocol (pure), `logic/syncClient.ts` is the four HTTP operations with `fetch`
  injected, `logic/syncRun.ts` is the sequence (found or unlock the vault, pull,
  then push). AppState supplies the ports. Do not put protocol rules in the
  client or HTTP in the protocol: the sequence is the only part that needs a
  fake, and it has one.
- **A pull is applied before a push, always.** `runSync` pushes last, so a device
  that pulls a newer copy never writes its stale one over it.
- **A revision that will not decrypt stops the run** rather than half-applying,
  and **a superseded local change is reported** — under Option A the server wins,
  so the user is told their unsent edit was replaced.
- **A corrupt sync state falls back to OFF.** Enabling sync by accident is the one
  failure that leaks data, so `parseSyncState` reads anything unreadable as off.
- **The sync passphrase is remembered, sealed, like the backup one.** A pull on
  open cannot ask for it. It is the same trade-off already made for the auto
  backup, and it is stated on the screen rather than implied away.
- **Sync needs its own passphrase, and the device key cannot stand in for it.**
  The ledger's key is in this phone's keystore and never leaves it, so a second
  device could not open the ciphertext with it — and the server is not allowed to
  hold it, because the vault is zero-knowledge. The passphrase is what unwraps
  the vault key once per device, which is why the row asks for one even though
  the ledger is already encrypted at rest. A Drive backup is a different thing:
  it is sealed only if the user set a backup passphrase, and it is restored by
  hand rather than merged.
- **A row with no `action` shows nothing on the right.** `ReadOnlyRow` used to
  fall back to "Not built", so stripping the em-dash from the Signed in and Drive
  backup rows turned them into "Not Built" — a wrong answer, and a word the owner
  never asked for. The fallback is gone (and `common.notBuilt` with it); a row
  that only reports a state carries its answer in `sub`. The Back up button also
  keeps its label while it runs — no "Working…" — and is disabled meanwhile so a
  second tap cannot start a second upload.
- **The renewal goes through the worker too, and only `invalid_grant` signs
  anyone out.** A web OAuth client needs its secret to *renew* as much as to
  exchange — measured with this app's own client id, a refresh posted straight to
  Google answers `invalid_request: client_secret is missing`. The app used to
  refresh directly, so every renewal failed, the Drive call answered 401 an hour
  after signing in and the tokens were cleared: the app "logged itself out".
  `POST /token` now takes `{ refreshToken }` as well as a code, `refreshViaWorker`
  is the app's door, and `freshAccessToken` clears the tokens **only** for a 400
  whose body says `invalid_grant` — a 400 for any other reason (a worker that
  predates the grant, so it answers "No authorisation code.") is a deployment
  problem and must not force a sign-out. A 502 keeps the tokens, because being
  offline is not being revoked. **The worker must be deployed with this route or
  sessions still end at the hour** — the app change alone cannot fix it.
- **An expired Google grant is a toast, and it signs you out.** A 401 from Drive
  throws one named message (`EXPIRED_SIGN_IN` in `logic/driveBackup.ts`) instead
  of an inline `Notice`, because the fix is a different action, not a correction
  to a field. The store compares that same constant and clears the stored tokens
  as it returns the error: keeping them left the card reading "Signed in" while
  the toast said "sign in again", with no Sign in button to act on. Verified
  against a real 401 with a fake token — the toast appears, the card flips to
  "Sign in with Google".
- **Sync has no button.** It is automatic, so the two moments it can start are
  enabling it and submitting the passphrase — `onSubmit` on the field (the
  keyboard's own done key) runs it, and the switch runs it when it turns on. The
  manual "Sync now" button was removed at the owner's request. A sync that
  cannot run says why in the same block (`syncError`): it used to return
  "Enter your sync passphrase" and set nothing, so a first run with automatic on
  looked like a switch that did nothing.
- **The server is zero-knowledge by construction.** It stores a `VaultRecord` and
  `EncryptedBlob`s and can open neither; identity is the Google `sub` from the
  caller's own token. `worker/src/vault.js` answers 503 without its KV binding,
  so a deployment that forgot one fails loudly instead of accepting a ledger.
- **A build with no `EXPO_PUBLIC_SYNC_URL` says so** ("This build has no sync
  server set up, so sync is off") rather than showing a switch that cannot work.
  The variable is inlined at build time, so the OTA that ships sync must be built
  with it. `docs/SYNC.md` has the three deployment steps.

### Shared goals — sharing, and who the money is

- **`shareGoal` is the only way a personal goal becomes shared**, and it keeps the
  target, the currency and every top-up: sharing must not move a finish line the
  owner already set. People are then added through the goal **editor**, which
  already writes `shared.people` — the goal screen's People card has no second
  form, its "Add person" opens that editor. Do not fork a second people form.
- **A top-up carries `by`** (`GoalContribution.by`), validated to a person on the
  goal. An unattributed top-up is yours, which is what every contribution written
  before sharing was. A `by` that is not on the goal is refused, not stored: the
  slice would vanish from the split while still counting in the total.
- **Nobody can pause anybody else.** `pauseMySide`/`resumeMySide` write
  `shared.mePausedAt` and nothing writes a person's `pausedAt` — a pause is that
  person's to make on their own device. Do not add a mutation "for convenience"
  that moves another person's flag.
- **What is still missing is the invite link** (join by code, which needs the
  deployed worker), and the other person's live data — which is the sync above.

### Known gaps

- **Notifications show in the app, and reach the system, on both platforms.**
  `logic/notify.ts` decides what is due — a budget that has turned amber or red, a
  planned payment inside the user's lead time, a maturing term, a goal — and
  `ui/NoticeSheet.tsx` lists the unacknowledged ones over every screen. The
  browser's own Notification is raised as well where the user allowed it
  (`ui/notify.ts`), and a phone raises a real system notification through
  `expo-notifications` (`ui/notify.native.ts`). On a device the sheet keeps the
  reminder until it is acknowledged, because that is the channel that cannot be
  refused or missed. A budget turning amber is noticed only while the app is
  open (a browser has no background process), but **a dated reminder — a payment,
  a maturity, an ex-dividend day — is scheduled with the phone and arrives with
  Allfold closed**.
- **Import reads CSV, QIF, OFX, Excel (.xlsx) and JSON.** It takes multiple files
  at once and **works out each file's currency from the file itself** — an OFX
  `<CURDEF>` tag, a currency column or code in a header, or a currency symbol on
  the amounts — rather than asking. When the detected currency has no account yet,
  the import **creates one**: a wallet and an account in that currency, the account
  typed from the file (a QIF `!Type:Bank` / `!Type:CCard` / `!Type:Cash` section, or
  an OFX bank statement, becomes a Bank / Credit card / Cash account, else Bank).
  So a foreign-currency file is never a dead end, and its amounts land in their own
  currency instead of being booked into the primary one. The detected currency and
  account are shown and stay correctable before anything is written. **The
  direction of every row is read from the file, not assumed:** a money-out /
  money-in column pair is preferred over a single amount column, a signed amount
  keeps its sign, and a "Debit"/"Credit" (or "DR"/"CR") direction column signs an
  all-positive amount column — so a bank export is never read as all income. Each
  format has a **downloadable sample file** — one small valid file, built by
  `logic/samples.ts` from the same generators the tests use — so the user can see
  the shape before trying their own. A sample is a file to look at, not data in
  the ledger. The samples are offered on the import screen, and on the Wallets
  home screen while the ledger is still empty (the `TrySampleCard`), so a
  first-time user can download one and open Import without going through Settings.
- **Export and backup to a file is built** (phase 10a), **and a backup can be
  encrypted** (format 2). Settings' "Export & backup" writes the whole dataset to
  a file and restores one back, replacing what is on the device. The backup screen
  also offers a **sample backup** (a backup of the demo ledger), so Restore can be
  tried without risking the user's own data.

  **Two formats, and format 1 must keep restoring.** `format: 1` is plain JSON —
  exactly as private as the device it is saved to. `format: 2` is sealed under an
  optional passphrase: `createVault` derives a key with Argon2id, `encrypt` seals
  the payload with AES-GCM, `unlockVault`/`decrypt` open it. A plain file is the
  default (blank passphrase), so an existing habit and every backup already on
  disk keep working. Encryption is **optional, never mandatory** — making it
  required would strand every format-1 file a user already has.

  **Plain is the default, and encryption is a switch the user turns on later.**
  The Drive block is a `ToggleRow` ("Encrypt backups") over the passphrase field,
  not a field that is always there: off means plain, and off is where a fresh
  install starts. Turning it on reveals the field, and while it is on **a
  passphrase is required** — `backUpNow('')` writes a plain file, so an empty
  field under an "Encrypt backups" switch would be a lie; the button stays
  disabled until `MIN_PASSPHRASE_LENGTH`, with that reason as its own hint.
  Turning the switch off clears the remembered passphrase
  (`setBackupPassphrase('')`), so the next backup — manual or automatic — is
  plain, replacing the sealed copy with an open one. That downgrade is the
  user's choice, which is why the switch has to say what it does.

  Three rules that must hold:
  - **The sealed payload is the plain envelope.** `readEncryptedBackup` decrypts
    and hands the bytes to `readBackup`, so there is one validator and the two
    formats cannot drift about what a valid dataset is. Do not write a second
    dataset check for the encrypted path.
  - **`savedAt` is AAD, not just a field.** It sits outside the ciphertext so a
    file can be identified (and a passphrase asked for) before any 2s derivation;
    that makes it rewritable by whoever holds the file, so it is bound to the tag.
    A test rewrites it and asserts the open fails — dropping the AAD fails it.
  - **`inspectBackup` runs before any passphrase prompt**, so a file that is not a
    backup is refused without a derivation, and an encrypted file is recognised
    without one.
  - The passphrase floor is `vault.ts`'s `MIN_PASSPHRASE_LENGTH`; the screen does
    not invent a second number. A passphrase is a secret, so its field is
    `autoCapitalize="none"` — `TextField` capitalises by default, which would
    silently alter it.
- **Backup to Google Drive is built; Dropbox is not.** Settings › Account &
  Backup signs in with Google and writes one file to the app's hidden Drive
  folder (`drive.appdata`, so nothing else in the user's Drive is visible to the
  app and no Google verification is needed). The backup is the same envelope
  Export writes and can be sealed with a passphrase before it leaves the device;
  Restore from Drive reads it back through the same validator. **Sign-in is asked
  for here, never at setup** — a backup means nothing to someone with an empty
  ledger — and Wallets carries a dismissible card once the ledger has an entry in
  it. Nothing is uploaded until the user presses "Back up now": there is no
  auto-sync, which is still "Not built" in Settings. The build needs
  `expo.extra.googleClientId` filled in; until then the row says so instead of
  failing silently.
- **Insight takes any window.** The named periods, or a custom one — the user
  types a number and picks days, weeks, months or years — and the comparison is
  the previous period, the same window a year earlier, or a window ending on a
  past date the user enters.
- **No sync.** Export and backup to a *file* is built (phase 10a) and can be
  encrypted with a passphrase (format 2).
- **The ledger is encrypted at rest by default on a device, with no passphrase.**
  `logic/deviceKey.ts` makes a 32-byte key on the first launch and keeps it in
  the **OS keystore** (`expo-secure-store` — Android Keystore / iOS Keychain), so
  `logic/secureStore.ts` seals the dataset value behind the same `KeyValueStore`
  seam with nothing asked of the user. `state/Security.tsx` opens the key at
  launch (status `opening`) and the app does not mount until it has, because
  `loadData` reads an absent dataset as a first run and would seed the sample
  over a real ledger. **The web has no keystore**, so `deviceKeyRuntime.ts`
  returns `null` and the store stays plain there — a key in `localStorage` would
  sit beside the ciphertext and protect nothing. **There is no passphrase any
  more** — the device key is the whole story, and Settings shows it as a fact
  (Encrypted at rest) with the auto-lock choice beside it, not as a preference.
  Auto-lock asks the OS for its own credential when it unlocks, which is the only
  "ask" left and the device's to answer.

  Four rules, each of which is a way to lose a ledger:
  - **The key is saved before anything is sealed with it.** A crash in between
    leaves a key and plaintext, and the next launch seals them. The other order
    leaves ciphertext whose key was never stored.
  - **A sealed value with no key held reads as `null`, never as ciphertext**, and
    `isLocked()` is true for it — otherwise `loadData` cannot parse the blob,
    falls back to the seed, and writes the sample over the records.
  - **A sealed value with the key gone is refused, not re-keyed.** `enableDevice`
    throws "…a key this device no longer has" rather than making a fresh key and
    carrying on over a ledger it cannot open.
  - **A plaintext value under a device key is tampering**, and `openDevice`
    refuses it. Plaintext is only legitimate before any key exists (the
    migration).
  - The wipe re-seals the empty ledger under a **new** key and erases the old one
    first, so the previous ciphertext is unopenable afterwards. `rekey` reads the
    store as it is at that moment, never the in-memory cache, which still holds
    the ledger being erased.
- **Hermes has no WebCrypto, and that broke every encrypted path on a phone.**
  `crypto.subtle` and `crypto.getRandomValues` do not exist on a device, so the
  passphrase vault (and now the device key) threw "This device cannot encrypt
  data" — a feature that looked built and had never run. Two seams fix it:
  `logic/random.ts` / `random.native.ts` (the web CSPRNG, or `expo-crypto`'s OS
  one) and a pure-JS AES-GCM fallback in `vault.ts` (`@noble/ciphers`, loaded
  lazily and only where WebCrypto is absent). Both produce the **same envelope**
  — nonce ‖ ciphertext ‖ tag — so a value sealed on a phone opens in a browser,
  and a backup moves between them. `tests/deviceKey.test.mjs` pins that. Do not
  "simplify" this back to one implementation: WebCrypto alone is dead on a
  device, and the JS cipher alone is a needless cost on the web.
- **There is no passphrase, and the store is still sealed.** The ledger is
  encrypted at rest with a key kept in the platform keystore (`logic/secureStore.ts`
  behind `KeyValueStore`, the key from `logic/deviceKeyRuntime.native.ts`). A
  first run makes the key and seals whatever is already stored, so nothing asks
  the user anything and an install that predates this is migrated in the same
  step. On the web there is no keystore, so the ledger is plain — and Settings
  says exactly that rather than implying a protection a browser cannot give.
- **The lock screen is a gate, not a sheet, and it is the *device's* lock.**
  `state/Security.tsx` holds the data key in memory and renders `LockScreen` in
  place of the tree while it is absent. Auto-lock drops the key after the chosen
  idle period and on leaving the app; unlocking asks the OS to confirm the owner
  (`ui/biometrics.ts`, `expo-local-authentication`, device-credential fallback
  allowed) and only then reads the key back. The gate sits **outside
  `AppProvider`** because `loadData` reads an absent dataset as a first run and
  writes the seed back — mounting the store against a locked ledger would seed
  demo data over real records.
- **A lock with nothing to lock is a picture of a lock, so there is none on the
  web.** `lock()` is a no-op without a keystore, and the Security row says so.
  Do not "fix" this by locking a browser: there is no key to drop, so it would
  only hide data that is still readable in browser storage.
- **`expo-local-authentication` is optional at runtime.** It is a native module,
  so a binary that predates it (an older APK taking an over-the-air update) has
  no such module; `ui/biometrics.ts` requires it lazily inside a try/catch and
  treats "cannot ask" as no check, so the lock screen opens on the tap instead of
  crashing. A top-level import would take the whole bundle down on that binary.
- **Anything drawn above the gate must not call `useApp`.** The lock screen has
  no `AppProvider` above it, by design, so `useT` reads the store through
  `useAppOrNull` and falls back to the language preference — which is why
  `allfold.language` is in `BOOTSTRAP_KEYS`. `tests/lockScreen.test.mjs` scans for
  a `useApp(` call in `App.tsx`, `LockScreen.tsx` and `useT.ts`.
- **The wipe and the passphrase are gone; "Clear all data" is the erase.** It
  writes a valid, empty, `seeded: false` ledger (never a bare `null`, which would
  reseed the sample). Wipe-after-failed-attempts went with the passphrase: there
  is no guessing to count when the OS holds the key.
- **The lock is opt-in, and its key is named once.** `AUTO_LOCK_KEY` in
  `logic/autoLock.ts` is the only place the storage key is written down; the
  settings read it and `Security.tsx` arms its timer from it. They were two
  literals once, both `allfold.autoLock`, and moving one to `.v2` left the other
  reading a key nothing wrote — so the lock **silently stopped arming** while the
  picker showed "30 sec". The `.v2` exists because the old value was the old
  default (1 min) that nobody chose: it is dropped on load, not migrated, so
  every install starts **Off**.
- **`unlock()` must not go `ready` unless the key is actually in hand.** It asks
  `openDevice()` and then `isOpen()`; a keystore that lost the key is a failure
  to report, never a reason to build the app — `loadData` reads an unreadable
  ledger as a first run and would write the sample over it.
- **`lock()` zeroes the key, so a queued write must hold a copy.** `set` captures
  `dataKey.slice()`; capturing the buffer itself meant a write still in the queue
  when the idle timer fired sealed its value under zeroes — ciphertext nothing
  can open, written over a good one.
- **The lock screen wears the mark, not a star.** `assets/icon.png`, 64px, the
  same file onboarding uses. The `Opening` beat draws it too (dimmed, no text):
  a blank frame is indistinguishable from a crash, and this is the one moment
  the app has nothing else to show.
- **The PWA is installable.** A manifest, home-screen icons and a service worker
  make the app install to a home screen and open offline from the last good
  bundle. There is no native build yet.
- **Rates refresh in the background where the platform allows it.** The service
  worker handles a periodic background sync that fetches the rate feed while the
  app is closed, writing the raw body to a Cache Storage entry the app also reads
  (`allfold-rates`). This is best-effort: the browser decides whether and how
  often to run it (Chrome and Chromium-based browsers only; Safari and Firefox do
  not implement Periodic Background Sync at all), so the app always refreshes on
  open too. The worker stores the body unparsed — the rate inversion stays in
  `logic/rates.ts`, in one place.
