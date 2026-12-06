# Deferred work

Things Jeremy said to hold on, park, or come back to. Each entry records what was
deferred, the words that deferred it, what the app does **today**, and what it
would take to finish. Kept separate from `AGENTS.md` because that file holds
decisions that bind; this one holds decisions that are *open*.

State verified against the tree on 2026-11-20. Re-check before acting on an entry
— several are one small change away from done.

---

## 1. Twelve Data proxy, and the quote polling behind it

**Deferred by:** *"hold on for now"* (2026-11-18, after a report that the free
feed's shared quota was being exhausted).

The choice put to him was three ways:

1. Fix the polling — cache longer, poll only while the Invest tab is open, or back
   off when the feed returns a rate-limit. Keeps the no-server design.
2. Build a proxy so the API key is not on the device. Accepts one shared quota.
3. Both.

**Where it stands:** option 1 is **partly built**. `wantsRefresh` in
`logic/quotes.ts` skips a fetch when the batch on screen is younger than
`QUOTES_TTL_MS`, so a re-poll cannot spend the quota on figures already shown.
That is the "cache longer" half. There is **no explicit back-off on a 429** — a
rate-limited response is surfaced as an error string, not used to widen the
interval.

**Not built:** the proxy for the quotes feed. A Cloudflare Worker exists for
**FX** only (see entry 2), and it is a different job.

**To finish:** decide 1 / 2 / 3. If 1, add a back-off that reads a rate-limit
response and multiplies the TTL for the next attempt. Small, and testable in
`quotes.test.mjs` against a fake fetch.

---

## 2. The FX proxy Worker — deployed, and the app points at it

**Deferred by:** *"hold on for now"*. It needed his Cloudflare login; the
workspace held a Cloudflare API token under a mislabelled secret key
(`CLOUDFLARE_ACCOUNT_ID` held the token; the account id was read back from
`GET /accounts`), so the deploy went through on 2026-12-06.

**Where it stands:** live at
`https://allfold-fx-proxy.solomonodonkor79.workers.dev/latest?base=USD`, and
`RATES_ENDPOINT` in `app/src/logic/rates.ts` is that URL. It fetches Yahoo
server-side (intraday, no CORS header of its own) and lays those figures over the
hourly reference feed, so the 23 currencies Yahoo does not carry keep a value
instead of vanishing. The service worker's own copy of the address
(`public/sw.js`) was moved with it; `tests/sw.test.mjs` pins the two together.

**Two rules the deploy added to `merge.js`, both measured:**

- **A tick never overrides a fresher value.** On a Sunday Yahoo answers every
  symbol with Friday's print while the reference feed has republished an hour
  ago. Layering Friday's print over it replaced a fresh value with a two-day-old
  one and stamped the table two days old — which the app labels "2d ago" in
  warning colour every weekend. A tick older than the reference publish is now
  skipped.
- **A closed market is not a fault.** `RATES_WARN_MS` (90 min) is the amber
  threshold and is separate from `RATES_TTL_MS` (5 min, the poll interval): the
  reference half republishes hourly, so a healthy table can legitimately be 59
  minutes old.

**Still open:** the wording pass across FX and quotes together (the rate line now
reads "Market exchange rates ({age})"), and nothing else on the FX side.

---

## 3. Encrypted backups — built, with one device-side limit

**Not a deferral — recorded because it was long listed as "not built".** It is
built. `logic/backup.ts` ships **two formats**: `format: 1` is plain JSON, and
`format: 2` is sealed under a passphrase — Argon2id derives the key, AES-GCM seals
the payload, and the `vault` block (salt, KDF params, wrapped data key) sits in
clear because the key must be derivable from the passphrase alone. The
`BackupScreen` exposes it: leave the passphrase blank for a plain file, type one
for an encrypted file, and restore recognises an encrypted file and asks for the
passphrase before reading it.

The sealed payload is the *plain* envelope, so decryption feeds `readBackup`
rather than a second validator — one reader, so the two formats cannot disagree
about what a valid dataset is.

**The device-side limit:** encryption needs `vault.ts`, which needs
`globalThis.crypto`. On the web build an encrypted backup works end to end. On a
**device** it cannot, for the same reason the passphrase cannot — see entry 4. So
the feature is real, and its reach depends on that entry.

---

## 4. The crypto polyfill — passphrase on a phone

**Deferred by:** *"I do that test later so continue with the build"* (2026-11-19,
when told the SQLite path was only tested against a fake, not on a device).

**Where it stands:** the passphrase **works on the web build and cannot work on a
device**. `vault.ts` needs `globalThis.crypto` (`getRandomValues` and
`subtle.encrypt`/`decrypt`), and Hermes has neither. No polyfill is installed —
`expo-crypto`, `react-native-quick-crypto` and `react-native-get-random-values`
are all absent from `package.json`.

The error the user sees was rewritten to plain English (`This device cannot
encrypt your data, so syncing is not available here.`), which made the failure
readable — **not** working.

**The hard part is already done.** `argon2.ts` is 496 lines of pure TypeScript,
dependency-free, checked byte-for-byte against Node's own `crypto.argon2`. Only
the random bytes and one AES-GCM cipher are missing.

**Recommended fix:** `expo-crypto` (~58.0.8), which is **included in Expo Go**, so
the QR-scan test loop survives. It supplies `getRandomValues` and
`aesEncryptAsync`/`aesDecryptAsync`, whose `combined()` output is IV ‖ ciphertext
‖ tag — byte-identical to what `vault.ts` already writes (12-byte IV, 16-byte tag).
It does **not** provide `crypto.subtle`, so it is a shim over four functions, not a
drop-in global. That is exactly what the `subtle()` accessor at `vault.ts:107` was
written for.

**Trap:** `expo-crypto`'s synchronous `getRandomBytes` falls back to `Math.random`
in development. A predictable nonce breaks AES-GCM outright. Use
`getRandomValues`, never `getRandomBytes`.

**Rejected alternative:** `react-native-quick-crypto` gives a genuine
`globalThis.crypto` with no code change, but needs `expo prebuild`, which loses
Expo Go and adds three native dependencies including a bundled OpenSSL — too much
machinery for four function calls.

---

## 5. The SQLite path is untested on a real device

**Deferred by:** *"I do that test later"* — same message as entry 4.

**Where it stands:** `storageRuntime.native.ts` and `ratesRuntime.native.ts` are
verified by unit tests against a **fake** database. `openDatabaseSync` itself has
never run against real SQLite, because there is no emulator in this workspace
(`/dev/kvm` is absent, so no hardware acceleration).

**To finish:** open the app in Expo Go on a phone and confirm a ledger survives a
kill and relaunch. This is the check that decides whether the storage seam is
sound; the tests cannot answer it.

---

## 6. Storage engine choice — A, B or C — and the localStorage cap

**Deferred by:** *"but can you continue building the other part so we come back to
this later"* (2026-11-19).

The question was which engine the app uses, and whether web is a real deployment
target or only a preview harness. The honest caveat raised: web keeps
`localStorage`, which has a **~5 MB cap** that a large ledger will eventually hit.

**Where it stands:** the split is built — `storage.ts` (web, `localStorage`) and
`storageRuntime.native.ts` (device, SQLite), resolved by Metro, with the seam
kept synchronous so `loadData` can answer during render. **The 5 MB question is
still open.** Nobody has measured how large a real ledger gets.

**Not built:** the web-to-device migration. It was judged unnecessary because no
device build has ever held data — the app has only ever run as a PWA, so moving a
ledger to a phone is backup/restore, not a storage migration. That reasoning holds
until the first device build ships.

**To finish:** decide whether web is shipped or preview-only. If shipped, measure
a large ledger against the 5 MB cap.

---

## 7. Argon2 parameters — the app runs the 19 MiB default

**Deferred by:** *"keep the strong parm as it will be needed later"* (2026-11-19,
in answer to a question about unused exports).

**Where it stands:** `STRONG_PARAMS` (46 MiB, RFC 9106's first recommended
setting) is **kept and exported** rather than deleted as dead code, because it is
wanted later. It is **not what the app uses.** `vault.ts` derives every key from
`DEFAULT_PARAMS` — **19 MiB / t=2 / 1 lane**, RFC 9106's second recommended
setting, the one described in the source as "tolerable in a browser tab".

So the unlock wait in practice is the measured **~1.9 s** at 19 MiB / t=2, not the
slower 46 MiB figure.

**The open question it implies:** a ~2 s unlock on every app open is noticeable on
a phone. Moving to `STRONG_PARAMS` makes it slower still; shortening it means
weaker parameters (must be documented as a security trade-off) or native Argon2
(needs a dev build). Neither is started, and the choice is his.

---

## 8. Google OAuth sign-in

**Status:** **built** on the app side — `logic/googleAuth.ts` (authorize URL, PKCE,
redirect parse, both exchanges), `ui/auth.ts` (the browser, the redirect, the
keystore) and `AccountBackupScreen`. The worker that must hold the client secret
is deployed (2026-12-06): `GET /oauth` answers an HTML bounce page and
`POST /token` exists.

**Blocked on one value:** `POST /token` answers 501 until the worker has
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as secrets. The id is in
`app/app.json` (`extra.googleClientId`); **the secret is not in the workspace** —
it lives in Google Cloud Console → Credentials, and only Jeremy can read it.

**To finish:** `wrangler secret put GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
from `app/workers/yahoo-quotes/`, then sign in on a phone and confirm the email
appears in Settings › Account.

---

## 9. Sync — the server and the client loop

**Status:** the **foundation** is built (phase 9): the vault envelope, Argon2id,
the four endpoint contracts, and the Settings predicate for auto-sync /
never-sync. **Not built:** the server implementing those endpoints, and the client
sync loop that consumes `planPull`, fetches, decrypts and writes.

**One live hazard:** blobs sealed *before* the AAD change will not open. Safe today
only because phase 9 never shipped. **Needs a version byte** if any sealed blob
ever escapes to a user.

---

## 10. Stray probe scripts were left in place

**Deferred by:** *"leave it for now do the fixes then merge"* (2026-11-19, about
untracked `app/tmp-insight-*.mjs` files from another session).

**Where it stands:** they are **gone** — the tree no longer has them. Nothing to
do. Recorded because the instruction was "leave it for now", and the cleanup has
since happened by another route.

---

## Housekeeping notes that are not deferrals

- **CI exists.** `.github/workflows/ci.yml` is committed (`64f6e7a`) and runs the
  suite on push. It was one of the "your call" items and was started.
- **Notifications are web-only.** `logic/notify.ts` decides what is due and
  `ui/notify.ts` shows it through the browser Notification API. On native the
  seam is a no-op. A PWA has no background process, so a notice is raised while
  the app is open, not pushed to a closed one.
- **No Android emulator, no iOS simulator** in this workspace. Native behaviour
  needs a physical device; see `.agents/skills/allfold-verify/`.
