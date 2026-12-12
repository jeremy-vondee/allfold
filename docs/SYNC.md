# Sync (phase 9) — what is built, and the decision it settles

> **Status: the security core and the protocol are built. Nothing talks to a
> server yet.** `logic/vault.ts`, `logic/sync.ts`, `logic/argon2.ts` and
> `logic/blake2b.ts` exist and are tested. There is no OAuth flow, no server, no
> Settings UI, and no network call in the app. Read the "Not built" section
> before assuming phase 9 is done.

`BACKEND-SCHEMA.md` left one decision genuinely open and said it must be settled
before code: **where the encryption key comes from** (§5). That is settled here,
because the envelope shape is the one thing that is painful to change once real
data exists.

## The decision: passphrase-derived key, wrapping a random data key

Two layers, which is what makes a passphrase change cheap:

```
passphrase ──Argon2id(salt, params)──► KEK
                                       │
                          unwraps ─────┴─────► data key (32 random bytes)
                                                    │
                                     AES-GCM ───────┴─────► ciphertext blob
```

- **The KEK is derived, never stored.** Argon2id over the passphrase, with a
  random 16-byte salt stored beside it.
- **The data key is random and independent.** It is what encrypts the dataset.
  It is stored only wrapped under the KEK.
- **So changing the passphrase re-wraps one 32-byte key** (`rewrapVault`) rather
  than re-encrypting the whole dataset. A test pins that existing blobs still
  open after a rewrap.
- **The server holds `kdf` parameters and `wrappedKey`.** It cannot derive the
  KEK without the passphrase, and cannot open the data key without the KEK. That
  is the zero-knowledge property, stated as a property of the data flow rather
  than as a promise.

Rejected: **device-held key only** (no passphrase). It would make the native
keychain the sole holder, so a lost device means lost data with no recovery path
and no way to open the vault on a second device — which defeats the point of
sync. The native keychain still has a role (biometric unlock caching the derived
key), but it cannot be the only source.

## The Argon2 problem, and what was done about it

**WebCrypto has no Argon2.** It has AES-GCM, SHA-2 and PBKDF2, and that is all.
The locked decision is "Argon2id + AES-GCM" and the app ships as a PWA, so the
KDF the product promised did not exist on the target platform. Node has it built
in, which is why this was not obvious from the server side.

The options were: substitute PBKDF2 (a real weakening, and the envelope would
then say `argon2id` while doing something else), take a WASM dependency (against
the no-third-party-code rule for a finance app), or implement it. It is
implemented: `logic/argon2.ts`, RFC 9106, no dependency.

**It is verified against the reference implementation, not asserted.** Node's
`crypto.argon2Sync` is the reference C implementation, so `tests/argon2.test.mjs`
compares byte-for-byte at 1–4 lanes, 1–3 passes, and output lengths either side
of the 64-byte H' boundary. Five real bugs were found that way, every one of
which produced a plausible wrong key that a round-trip test would have accepted:

1. a 1 KiB initial block passed to a 64-byte hash;
2. `j1*j1` overflowing 2^53 in the reference-index mapping;
3. the compression function permuting twice instead of once;
4. `fBlaMka` masking the product before doubling it;
5. the lane and block index swapped in the initial block.

Also confirmed in Chromium: identical output to Node, and the vault round-trips
with no page errors.

### The cost, stated plainly

Argon2 is *meant* to be slow. The first implementation used BigInt for the
64-bit words, which is correct but was far slower than it needed to be: the
mixing function's `2 * (x_lo * y_lo)` is a single exact multiply on numbers
below 2^32, so it needs no 64-bit type at all.

Words are now two 32-bit halves in a `Uint32Array`, with the multiply done by
hand. Measured at RFC 9106's 19 MiB / t=2, in both Node and Chromium:

| Version | 19 MiB, t=2 | 46 MiB, t=1 |
|---|---|---|
| BigInt (first version) | ~4.4 s | ~5.2 s |
| 32-bit halves (now) | **~1.9 s** | ~2.3 s |
| Node native (C) | ~32 ms | — |

So the rewrite bought 2.3×. That is a real improvement and it is free — the
bytes are identical, which the Node comparison pins. It is **not** enough on its
own: a 1.9-second freeze on unlock is still not a good experience.

**The freeze is now fixed, by yielding rather than by a worker.** A Web Worker
was the plan; it is not available in this stack. Metro cannot resolve
`new Worker(new URL('./worker.ts', import.meta.url))` — it treats the URL as a
module path and the export fails with *"Unable to resolve module
./worker.ts"*. Verified by wiring a probe into the real app entry and running
`expo export --platform web`, not assumed. A worker would need a bespoke bundler
config plus a separate entry file, and would still need the loading state.

So the core is a **generator** (`argon2Steps`) that yields every 64 blocks, and
two drivers over it:

- `argon2(...)` — drains it synchronously. Same bytes, same speed as before.
- `argon2Async(...)` — awaits between yields, so the thread goes back to the
  browser and the UI paints.

One implementation, because the two paths must produce identical keys; two copies
of that loop would eventually disagree. The vault's `deriveKey` — the single
choke point all three vault operations go through — now calls `argon2Async`, so
every unlock is non-blocking.

The yield primitive is a `MessageChannel` round trip, not `setTimeout(0)`:
`setTimeout` is clamped to ~4ms per call, which over ~150 chunks adds half a
second to every unlock, while a `MessageChannel` costs ~0.01ms. It exists on the
web, in Node and in React Native.

Measured in Chromium at production parameters (19 MiB, t=2), by counting
animation frames during the derivation:

| Driver | Total | Longest frame gap | Frames painted |
|---|---|---|---|
| `argon2` (blocking) | 1926 ms | **1927 ms** — frozen | **1** |
| `argon2Async` (yielding) | 1941 ms | **20 ms** | **118** |

The same arithmetic takes the same time; it simply no longer takes the whole
thread with it. 20ms is one frame — a spinner animates and the window stays
interactive.

That leaves two options for making the *wait* itself shorter, unchanged:

1. **Lower the parameters** — 8 MiB/t=1 is ~0.4 s now, but that is a genuine
   reduction in the work an attacker must do. It should be an explicit,
   documented choice, not a quiet default.
2. **A native/WASM Argon2 on device** — the right answer for the native phase,
   where a real Argon2 can be used and this module becomes the web fallback.

Recommendation: **keep the parameters** at RFC 9106's level on the web and take
the native Argon2 in the native phase. Do not lower the parameters to hide the
cost without saying so.

Two bugs were introduced and caught *during* the 32-bit rewrite, both by the Node
comparison and neither by inspection — which is the argument for keeping that
comparison as the gate:

- `p1 >>> 16` truncates to 32 bits before shifting, destroying the upper part of
  any partial product above 2^32. The fix is a `mul32` helper using
  `Math.floor`/`%`, verified against BigInt over boundary values.
- The G step xor'd *then* rotated in the wrong order; RFC 9106 is
  `rotr64(d ^ a, 32)`, and rotating first gives a different, plausible block.


## The protocol: whole-blob, last-write-wins

Option A from `BACKEND-SCHEMA.md` §4, as recommended there. The unit of sync is
the whole dataset — the same blob the app already persists — encrypted as one
unit. `baseSeq` is carried now so per-row merge (Option B) can be added later
without a migration.

The server surface is four operations and nothing else:

```
GET  /vault            → the VaultRecord, or 404
PUT  /vault            → store a VaultRecord
GET  /blobs?since=N    → every revision with seq > N, oldest first
POST /blobs            → append one; reject if baseSeq is stale
```

`logic/sync.ts` is pure: it returns a *plan* (`up-to-date`, `pull`,
`pull-superseded`) and performs no I/O. That is what makes the cases that lose an
edit testable without a server.

### `baseSeq` is authenticated, not just carried beside the ciphertext

`EncryptedBlob` is `{ ciphertext, baseSeq }`. The ciphertext is inside the
AES-GCM tag; `baseSeq` originally was not — it was a plain field next to it,
which meant anyone who could touch the blob (the server, under zero-knowledge
sync) could rewrite it without detection.

That is not cosmetic. `baseSeq` is the input to `planPull`'s supersede test: a
device with unsent work is told "the server moved past your base, your change was
superseded" only when a server revision's `baseSeq` reaches the device's. A
server that lowered `baseSeq` would suppress that warning and the device would
pull over its own unsent edit — **a silent data loss that no decryption failure
would ever reveal**, because every ciphertext involved is genuine.

So `baseSeq` is passed to AES-GCM as **additional authenticated data** (AAD).
AAD is covered by the tag but not encrypted, which is exactly the shape wanted: a
public value that must not change. It is encoded as a fixed-width big-endian
`uint64` (`DataView.setBigUint64`), not a string, so `7` and `7.0` cannot encode
differently, and a non-integer or negative value is refused rather than
authenticated loosely.

Consequences worth knowing:

- A rewrite of `baseSeq` now fails `openBlob` outright, in Node and in the
  browser's WebCrypto — both verified.
- The binding is **per blob**. `encrypt`/`decrypt` take an optional `aad`, so the
  raw cipher helpers stay usable for data with no external field to bind; the
  vault's `wrappedKey` and `check` pass none.
- A blob sealed by a build *before* this change will not open after it, because
  its tag covers no AAD. Phase 9 sync has never shipped, so there is no stored
  ciphertext in the wild to migrate — but if that ever stops being true, the blob
  format needs a version byte and a read path that tries both.

Two rules that carry weight:

- **A supersede requires unsent local work.** `planPull` takes the device's own
  `dirty` flag. Without it, a device that was merely behind was reported as
  having lost an edit — a test caught this.
- **A corrupt sync state falls back to sync OFF.** Enabling sync by accident is
  the one failure that leaks data, so only a literal `true` enables it.

### The KDF parameters are bounded, because the server chooses them

`VaultRecord.kdfParams` come back from the server, and under zero-knowledge sync
the server is **untrusted by definition**. They are not merely stored: they size
the derivation. `argon2.ts` sizes its memory array straight from `memoryKiB`, so
a record claiming a huge figure is a record that can kill the client.

That is not hypothetical. Before the bounds, one crafted `VaultRecord` measured:

| Claimed `kdfParams` | Result |
|---|---|
| `memoryKiB: 100_000` | 5.1 s hang, then succeeds |
| `memoryKiB: 1_000_000` | process killed |
| `iterations: 1_000_000` | process killed |
| `parallelism: 16_777_215` | process killed |

It is an availability break, not a confidentiality one — no key leaks — but it
happens on the unlock path the user cannot avoid, and it is the untrusted party
causing it.

**The ceilings live in `deriveKey` (`KDF_LIMITS` in `vault.ts`), not in
`argon2.ts`.** `argon2.ts` is a general RFC 9106 implementation and its own tests
use output lengths of 31, 64 and 100 bytes; a vault, by contrast, always wants a
32-byte AES-256 key. The floors (a salt under 8 bytes, zero passes) are the KDF's
business; the ceilings are the *vault envelope's* business, because the threat is
"an untrusted server chose this", which only the vault layer knows about.

Three things about the bound are deliberate:

- **It is on the product, not just each parameter.** Cost is linear in
  `memoryKiB × iterations` at ~50 µs per KiB-pass. Capping each value separately
  still allowed 1 GiB × 64 passes ≈ 55 minutes. `maxWork` bounds
  `memoryKiB × iterations`, and a test asserts that the product bound — not the
  per-parameter ceilings — is the binding constraint.
- **It refuses rather than clamps.** Silently deriving at a lower cost than the
  record states would make the stored parameters a lie about the work actually
  done. A server claiming 4 TB is broken or hostile; either way the honest answer
  is "cannot open this", not a quiet substitution.
- **It admits both RFC 9106 settings.** 19 MiB × 2 and 46 MiB × 1 both fit
  comfortably, and a test derives and unlocks a vault at each, so the bound can
  never be tightened into refusing a legitimate vault.

Sequence numbers get the same treatment for the same reason. `seq` and `baseSeq`
arrive from the server; `NaN` compares false against everything (so a revision is
silently filtered as "not fresh"), and `Infinity` propagates through
`recordPull`'s `Math.max` and wedges the cursor permanently — the device stops
pulling and nothing reports an error. `planPull` drops revisions whose `seq` or
`baseSeq` is not a non-negative integer, and `recordPull`/`recordPush` refuse to
store one. This corrupts the cursor rather than the data, so it is quieter and
worth guarding even though it is less severe than the KDF case.

## Not built

Phase 9 is not complete. Still missing, and none of it is small:

- **Google OAuth.** No sign-in flow exists.
- **A server.** The four operations above are specified, not implemented. Nothing
  in the repo makes a network call for sync.
- **The sync client.** The layer that takes a `planPull` result, fetches, decrypts
  and writes to the store.
- **Settings UI.** The auto-sync / never-sync choice has no screen.
- **An unlock screen.** The crypto is now non-blocking, so the screen that shows
  a spinner while `deriveKey` runs has a working path underneath it — but no such
  screen exists yet.
- **Backup to Google Drive / Dropbox** — phase 13, separate from sync.

## What a future session must not do

- **Do not substitute PBKDF2** while the envelope says `argon2id`. If the KDF
  changes, the name changes and the vault is a new format.
- **Do not lower the Argon2 parameters** to make a test faster without saying so
  in this file — it is a security decision, not a tuning knob.
- **Do not reuse a nonce.** A fresh random 96-bit nonce per encryption is what
  keeps GCM sound; a counter or a timestamp would not be. There is a test that
  equal plaintexts produce different ciphertext.
- **Do not move the passphrase floor out of `logic/`.** An empty passphrase is
  refused in `createVault` and `rewrapVault` so no screen can create a vault that
  anyone holding the record can open.
- **Do not remove the `kdfParams` bounds, or move them into a screen.** They are
  in `deriveKey` because that is the one path every derivation takes. A screen is
  not a guard: the parameters arrive from the server, and any future caller that
  skips a screen-level check reopens the hang. The same goes for the `seq`
  validation in `planPull`/`recordPull`.
- **Do not "tidy" `KDF_LIMITS` down to match `DEFAULT_PARAMS`.** The ceiling is a
  limit on what a *server* may demand, not a statement of what the app uses. It
  has to stay above the strongest setting the app might adopt (`STRONG_PARAMS`,
  46 MiB), or a legitimate vault becomes unopenable.

## What is built, and what a deployment still needs

The protocol (`logic/sync.ts`), the client (`logic/syncClient.ts`), the sequence
(`logic/syncRun.ts`) and the server routes (`worker/src/vault.js`) are built and
tested. What is left is a deployment, because the app cannot invent a server:

1. **Create the KV namespace** and put its id in `worker/wrangler.toml`:

       cd worker && npx wrangler kv namespace create ALLFOLD_KV

   Without the binding the `/vault` and `/blobs` routes answer `503` rather than
   accepting a ledger they cannot store.
2. **Deploy the worker**: `npx wrangler deploy`. It serves FX at `/latest` and
   sync at `/vault` and `/blobs` from the same origin.
3. **Point the app at it**: set `EXPO_PUBLIC_SYNC_URL` to the deployed origin
   before `expo export` / `eas update`. It is inlined at build time, so the OTA
   that ships sync must be built with it.

   **Done (2026-12-06).** The deployed origin is
   `https://allfold-fx-proxy.solomonodonkor79.workers.dev`, set in every
   `app/eas.json` profile and in `app/.env` (gitignored, with `.env.example`
   carrying the same line). OTA `2e0d42e6-f7b0-46a6-bacb-d20a2f597579` on
   channel `preview`, runtime `0.2.2`, is the first bundle that ships it.

Until step 3, Settings says "This build has no sync server set up, so sync is
off." That is deliberate: a switch that cannot work is worse than an honest line.

### Rules the implementation keeps

- **The server never sees a passphrase, a data key or a plaintext ledger.** It
  holds a `VaultRecord` and a list of `EncryptedBlob`s. Identity is the Google
  `sub` from the caller's own token, so a user's vault follows the account and
  not the email.
- **Nothing is written to the server before a pull has been applied**
  (`runSync` pushes last).
- **A revision that will not decrypt stops the run.** It never half-applies.
- **A superseded local change is reported**, not silently replaced: under Option
  A the server wins, so the user is told.
- **A corrupt sync state falls back to OFF.** Enabling sync by accident is the
  one failure that leaks data.
- **The sync passphrase is remembered the same way the backup one is** — sealed
  in the device store — because a pull on open cannot ask. Clearing the
  passphrase is what stops it.
