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

Argon2 is *meant* to be slow. Ours is slower than it needs to be, because it is
BigInt arithmetic in JavaScript rather than native 64-bit ops:

| Settings | Ours (JS) | Node native (C) |
|---|---|---|
| 19 MiB, t=2 (RFC 9106 option 2) | **~4.5 s** | ~32 ms |
| 46 MiB, t=1 (RFC 9106 option 1) | ~5.2 s | — |
| 8 MiB, t=1 | ~0.9 s | — |

**This is the open blocker for phase 9 shipping.** A 4.5-second synchronous
freeze on unlock is not acceptable in a UI, and the honest options are:

1. **Run it in a Web Worker** — the freeze disappears, the wait does not. Needs a
   worker bundle and a loading state; the 4.5 s is still felt.
2. **Lower the parameters** — 8 MiB/t=1 is ~0.9 s but is a genuine reduction in
   the work an attacker must do. It should be an explicit, documented choice, not
   a quiet default.
3. **A native/WASM Argon2 on device** — the right answer for the native phase,
   where a real Argon2 can be used and this module becomes the web fallback.

Recommendation: **1 + 3**, keeping the parameters strong on the web and moving to
a native implementation when the app leaves the browser. Do not lower the
parameters to hide the cost without saying so.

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

Two rules that carry weight:

- **A supersede requires unsent local work.** `planPull` takes the device's own
  `dirty` flag. Without it, a device that was merely behind was reported as
  having lost an edit — a test caught this.
- **A corrupt sync state falls back to sync OFF.** Enabling sync by accident is
  the one failure that leaks data, so only a literal `true` enables it.

## Not built

Phase 9 is not complete. Still missing, and none of it is small:

- **Google OAuth.** No sign-in flow exists.
- **A server.** The four operations above are specified, not implemented. Nothing
  in the repo makes a network call for sync.
- **The sync client.** The layer that takes a `planPull` result, fetches, decrypts
  and writes to the store.
- **Settings UI.** The auto-sync / never-sync choice has no screen.
- **The Web Worker** for Argon2 (see the cost table).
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
