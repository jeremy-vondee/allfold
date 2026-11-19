# Allfold — Backend Schema (proposal)

> **Status: proposal, not built.** Nothing in this file exists in code. It covers
> Phases 9 (sync) and 11 (security), which are not started. It is written now so
> those phases are *designed before they are built*, because their decisions are
> expensive to change later.
>
> Where this file states something as **fixed**, it is a locked decision from
> `AGENTS.md`. Where it states something as an **option**, it is genuinely open
> and needs the owner's call.

## 1. What the server must and must not do

The product's promise is that **your financial data never leaves your device in
a form anyone but you can read**. Sync is **optional** — the user chooses
auto-sync or never — but when it is on, something must leave, and it must be
ciphertext.

**Fixed (locked decisions):**

- Auth: **Google OAuth** (OAuth 2.0 + OIDC).
- Sync: **user-selectable in Settings** — auto-sync (push on change, pull on
  open) **or never sync**. **Zero-knowledge E2EE** whenever it is on.
- Backup: to the user's own **Google Drive or Dropbox** (see §8).
- Security: **Argon2id + AES-GCM**; biometric/passkey first, PIN fallback.

**Therefore the server:**

- **May** store: an account record, ciphertext blobs, and the metadata needed to
  sync them (ids, versions, timestamps, sizes).
- **Must not** be able to read: any amount, wallet name, holding, or transaction.
  The server is a **blind relay and a version log**, not a database of your
  money.
- **Is not required at all.** With sync off, the app runs fully local — the
  server is only ever reached when the user has opted in.

## 2. The local model the server has to mirror

Sync does not invent a new model; it ships the one that already exists. The local
side (`logic/store.ts`, `types.ts`) is:

- **One blob** — `allfold.data.v1` — holding the whole dataset: wallets,
  accounts, holdings, trades, transactions, transfers, budgets, planned,
  invoices, categories. Small (thousands of rows), read whole, written whole.
- Amounts as **integer minor units**, each with its currency alongside.
- A **schema version** inside the blob, with a top-up on load for older blobs.

This matters: the smallest correct sync design is one that treats the blob as the
unit, rather than decomposing it into per-row records. That is the recommendation
in §4.

## 3. Proposed server data model

```
users
  id            uuid            -- our own, not the Google subject
  provider      'google'
  provider_sub  text unique     -- the Google subject (stable id)
  created_at    timestamptz

-- The per-user encryption envelope. The server stores this but cannot open it.
vaults
  user_id       uuid  -> users.id
  -- Everything below is opaque to the server:
  kdf           text            -- e.g. 'argon2id'
  kdf_params    jsonb           -- salt, memory, iterations, parallelism
  wrapped_key   bytea           -- the data key, wrapped by the key derived from
                                -- the passphrase/PIN. Server cannot unwrap it.
  created_at    timestamptz

-- The version log. One row per accepted revision of a user's (encrypted) blob.
blobs
  id            uuid
  user_id       uuid  -> users.id
  seq           bigint          -- monotonic per user; the sync cursor
  ciphertext    bytea           -- AES-GCM(plaintext blob, data key)
  nonce         bytea
  device_id     uuid            -- which device wrote this revision
  base_seq      bigint          -- the seq this revision was built on (for merge)
  created_at    timestamptz
  unique (user_id, seq)

devices
  id            uuid
  user_id       uuid  -> users.id
  name          text
  last_seen_at  timestamptz
```

Notes:

- **`seq` is the sync cursor.** A client pulls everything with `seq > its own
  last-seen seq`. No timestamps are trusted for ordering — clocks disagree.
- **`base_seq`** records what a revision was built on, which is how the server
  (or a client) detects that two devices diverged and a merge is needed (§4).
- The server never sees a wallet, an amount, or a name. It sees a user, a blob
  counter, and bytes.

## 4. The sync protocol — the open decision

This is the crux and needs a choice. Three honest options:

### Option A — whole-blob, last-write-wins (recommended to start)

- The unit of sync is the **entire blob**. A change pushes a new encrypted blob.
- A client pulls any blob with `seq` newer than its own.
- Conflict: if two devices changed since the last shared `base_seq`, the newer
  push wins **wholesale**, and the loser's device is told its revision was
  superseded.

*Pros:* trivially simple, matches the local model exactly (the store already
reads and writes the blob whole), and there is only one thing to encrypt.
*Cons:* a concurrent edit on two devices loses one side's changes; fine for a
single-user app used on one device at a time, poor if two devices edit offline
simultaneously.

### Option B — per-entity rows, per-field merge

- Decompose the blob into rows (one per wallet/account/transaction) and sync
  those, merging field by field.

*Pros:* real merges, no lost edits.
*Cons:* a large rewrite of the storage layer (the blob would have to become
tables), a merge algorithm to design and test, and far more surface for bugs. It
fights the current architecture.

### Option C — operation log (CRDT-ish)

- Ship the *edits* (`mutate.ts` already returns a `Result` per edit) as an
  ordered log; replay on each device.

*Pros:* merge-friendly by construction.
*Cons:* the most complex; needs compaction and a stable op format; overkill for
the scale.

**Recommendation:** start with **Option A**, and design `base_seq` into the
schema now so **Option B can be added later without a migration**. The single-user,
single-device-at-a-time reality of this app makes A correct for now, and the
schema above does not preclude B.

## 5. Key derivation and E2EE — the open decision

Zero-knowledge means the server must never hold anything that opens the data. Two
sub-options for where the key comes from:

- **Passphrase/PIN-derived key.** Argon2id over a user-chosen secret produces the
  key-encryption key; that unwraps the data key. The server stores `kdf_params`
  and `wrapped_key` and can do neither. **Cost:** the user must remember a
  passphrase; losing it loses the data (there is no reset, by design).
- **Device-held key + passphrase.** The data key is generated on the device and
  wrapped by the passphrase; biometric unlock releases it from the native
  keychain. This is what "biometric/passkey first, PIN fallback" implies for the
  unlock UX.

**Both must be settled before Phase 9 code starts**, because the envelope shape
(`kdf`, `wrapped_key`) is the one thing that is genuinely painful to change once
real data exists.

## 6. What syncs and what does not

- **Syncs:** the data blob (wallets, accounts, holdings, trades, transactions,
  transfers, budgets, planned, invoices, categories).
- **Does not sync (stays local, per device):** the `Settings` object
  (`shortNumbers`, `flipHide`, `autoLock`) — these are device preferences.
- **Derived, never synced:** every total, ledger, allocation and forecast. They
  are recomputed from the blob on each device, so syncing them would only create
  a way for them to disagree.
- **Shared goals sync separately** — as their own small encrypted object beside
  the blob, not inside it. Two people saving towards one goal is the first
  feature that needs the server at all; its design is
  `docs/superpowers/specs/2026-11-14-shared-goals-design.md`, and the tables it
  implies are in §10 below. A shared goal's figures are still derived on each
  device, so two devices cannot disagree about a total.

## 7. Migration path from the local build

1. Phase 9 introduces auth and a vault. Until a user signs in, the app behaves
   exactly as now (local blob, no network).
2. On first sign-in the local blob is encrypted and pushed as `seq` 1.
3. A second device signs in, pulls, and decrypts with the same key material.
4. The local `KeyValueStore` seam is unchanged for the offline path; sync is a
   layer *beside* it, not a replacement. If SQLite arrives (native), it sits
   behind the same seam — see `TRD.md` §5.

**With sync set to "never":** steps 2–3 do not happen. The vault is never
created, no blob is pushed, and the server is never contacted. Backup to a file
(below) and the cloud backup in §8 are the only routes by which data leaves the
device, and only when the user asks.

## 8. Backup to the user's own cloud drive

Two backups exist. The **file backup** is built: Settings' "Export & backup"
writes the whole dataset to a single plain JSON file the user keeps, and restores
one back. It is **not encrypted** — it is exactly as private as where it is
stored — and it shares the dataset's stored shape (`logic/backup.ts` reuses
`toStored`/`parseStored`), not the E2EE envelope.

The **cloud backup** below is not built.

Backup to the cloud is **separate from sync** and uses the user's own storage,
not ours.

- **Google Drive** via the `drive.appdata` scope (non-sensitive — no Google
  verification needed). **Dropbox** via its equivalent "App Folder" scope.
- The backup is the **same encrypted blob** as sync: the provider stores
  ciphertext it cannot read, and the app folder is invisible to the user's other
  files.
- This means the E2EE envelope from §5 is shared by both features — the key
  handling is designed once.
- **Open:** is a backup a one-off export, or a rolling encrypted snapshot? And
  does restoring a backup require the same passphrase (it must, for the
  ciphertext to be readable)?

## 9. Open questions for the owner

1. **Sync model** — accept the Option A recommendation (simple, may lose a
   concurrent edit), or invest in B/C now?
2. **Key source** — a remembered passphrase (unrecoverable if lost), or device
   keychain + biometrics with a passphrase backup?
3. **What is a "device"?** — is a browser tab a device? (Affects `devices` and
   `device_id`.)
4. **Retention** — how many old blob revisions to keep server-side?
5. **Backup cadence** — one-off export or rolling snapshot, and to which provider
   first?

## 10. Shared goals — the relay tables (proposal, not built)

Shared goals need a second, smaller server shape beside the vault above: a relay
for **one encrypted goal shared between two people**. The full design is
`docs/superpowers/specs/2026-11-14-shared-goals-design.md`. The server here is
even blinder than the vault server — it never holds a usable key at all, because
each member's goal key is stored **wrapped to their own account**.

```
-- One shared goal. The relay knows it exists and who may read it; it can open
-- none of it.
shared_goals
  id            uuid            -- the goal id, shared by both members
  created_at    timestamptz
  seq           bigint          -- monotonic; the sync cursor, as for blobs
  owner_id      uuid  -> users.id

-- The version log, exactly as `blobs` above but per shared goal.
shared_goal_revisions
  id            uuid
  goal_id       uuid  -> shared_goals.id
  seq           bigint
  ciphertext    bytea           -- AES-GCM(goal + contributions, goal key)
  nonce         bytea
  device_id     uuid
  base_seq      bigint
  created_at    timestamptz
  unique (goal_id, seq)

-- Who may read a shared goal, and their wrapped copy of the goal key. The server
-- stores the wrapped key; it cannot unwrap it.
shared_goal_members
  goal_id       uuid  -> shared_goals.id
  user_id       uuid  -> users.id
  wrapped_key   bytea           -- goal key, wrapped to this user's account key
  joined_at     timestamptz
  primary key (goal_id, user_id)

-- Pending invitations. The secret that unwraps `wrapped_key` is NOT stored here
-- (it travels in the URL fragment and never reaches the server); this row holds
-- only what the server needs to hand the wrapped key over once.
shared_goal_invites
  id            uuid            -- the invite id that appears in the link
  goal_id       uuid  -> shared_goals.id
  wrapped_key   bytea           -- goal key, wrapped by the invite secret
  created_by    uuid  -> users.id
  expires_at    timestamptz     -- now() + the window the sharer chose (minutes,
                                -- hours or days); the only limit on who may join,
                                -- since the link is multi-use
  revoked_at    timestamptz     -- null while live; set to expire it early
  created_at    timestamptz
```

Notes:

- **The relay is blind by construction.** It holds ciphertext, ids, counters and
  wrapped keys. The invite secret lives only in the link's fragment (§5 of the
  shared-goals design), so the row above cannot open anything.
- **Removing a member re-keys.** `DELETE`ing the membership row is not enough —
  the removed person still knows the old goal key. The client generates a new
  goal key, re-encrypts, and re-wraps for the remaining members; the relay just
  stores the new rows. See §8 of the shared-goals design.
- **`seq` and `base_seq`** work exactly as in §3: `seq` is the cursor, and
  `base_seq` is how divergence is detected. Contributions merge by **set-union
  by id** (they are append-only records with globally-unique ids), and the goal's
  own fields merge last-writer-wins by `seq`.
- **Endpoints** are listed in §9 of the shared-goals design.
- **The relay enforces the limits, not the client.** A member is a writer into
  every other member's device, and the relay is the one party an attacker does not
  control, so the caps live there: members per goal (10), live invites per goal, a
  revision rate per minute, and a maximum `ciphertext` size. A client-side cap is
  a suggestion; the relay's is the control. See §9 of the shared-goals design for
  the proposed values.
