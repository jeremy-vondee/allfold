# Allfold — Shared Goals (design)

> **Status: proposal, not built.** Nothing in this file exists in code. It designs
> a way for two people to save towards one goal together, and the sync that makes
> it work. It extends `docs/BACKEND-SCHEMA.md` (Phases 9 sync and 11 security,
> also not started) rather than replacing it.
>
> Where this file states something as **fixed**, it is a locked decision from
> `AGENTS.md`. Where it states something as an **open**, it needs the owner's call.

## 0. The phrase

> **Anyone with the link can join.**

That is the access model in one line: an invitation link carries everything
needed to join a shared goal, and whoever holds it can join — no approval step,
no email allowlist.

The control is **time, not approval**. A link is live for a window **the sharer
chooses** — minutes, hours or days — and anyone holding it may join while it is
live. When it expires the link stops working and the sharer **creates a new one**.
So the link is a credential with a shelf life rather than an open door: the risk
of it leaking is bounded by the window the sharer set, and the fix for a leak is
to let it expire (or revoke it early) and issue a fresh one. See §6.

## 1. Intent

A savings goal today belongs to one person on one device. Two people saving for
the same thing — a wedding, a house deposit, a trip — have to keep two separate
goals and add them up by hand, or keep the number in one person's phone and
trust it.

Shared goals make that one goal: one target, one bar, both people able to put
money in, and both able to see it. It is a **general product feature** — it is
built for any two Allfold users who are saving for something together, not for
the product owner alone.

It is also the **first real customer of sync**. Sync (Phase 9) is a large,
late-order piece of work; shared goals need a slice of it — identity, a place two
people can reach, and a rule for merging their edits — but only a slice. Building
that slice for goals first keeps the hard parts (key delivery, merge rules,
membership) on the smallest possible surface, where they are cheap to get right
and cheap to reuse when the whole vault syncs later.

## 2. Goals

- **One goal, two contributors.** A shared goal is a single goal with a single
  target and a single progress bar; both members can add top-ups to it.
- **A link is the whole invitation.** The sharer taps once, gets a link, and
  sends it however they like (message, email, anything). The recipient opens it
  and is in.
- **Zero-knowledge.** The relay that carries the goal between the two people
  **cannot read it** — no amount, no name, no date. This is a locked decision
  (`AGENTS.md`), and the link mechanism is chosen so it holds (§5).
- **Offline-first is preserved.** Both people keep working with no connection;
  their copies meet when they are next online. The app never blocks on the
  network to show a goal.
- **Costs nothing to run.** Free tiers only (`AGENTS.md`): the relay is a
  Cloudflare Worker plus a small key-value store, well inside the free limits.
- **Reuses the seams that exist.** `KeyValueStore`, the `buildBackup` envelope,
  and `newId`'s globally-unique ids are all designed to make this a layer beside
  the current storage, not a rewrite of it.

## 3. Non-goals

- **Not whole-ledger sharing.** Sharing a goal does not share wallets, accounts,
  transactions or the net-worth figure. A shared goal is one object, and the rest
  of each person's ledger stays entirely private.
- **Not a joint account.** The app records top-ups; it never moves money. There
  is no payment, no escrow, no bank link (locked: no bank sync).
- **Not real-time collaborative editing.** Two people editing at once is handled
  by merging after the fact (§7), not by live presence or cursors.
- **Not multi-currency.** A goal has one currency (locked for goals today); both
  people contribute in it. A shared pot holding several currencies is a different
  feature.
- **Not a general sharing system.** No sharing wallets, budgets, invoices or
  reports. If the goal slice proves out, the same machinery is what the whole
  vault would later use — but that is a later decision, not this one.

## 4. Anti-goals

What would make this a failure even if it technically works:

- **The relay can read a goal.** Any design where plaintext touches the server
  fails the product's core promise outright.
- **A removed member keeps access.** "Remove" that only hides a row while the
  person still holds the key is a false promise and a security hole (§8).
- **A top-up silently vanishes.** The one thing a shared savings goal must never
  do is lose a contribution in a merge. Set-union of append-only records (§7) is
  chosen precisely because it cannot.
- **A leaked link is invisible.** If a link that escaped can be used with no
  expiry, no revoke, and no notice, the user cannot tell it happened and cannot
  undo it. Expiry bounds the damage; revoke and the join notice make it
  actionable (§6).
- **It forces sync on the unwilling.** A user who has sync set to "never"
  (locked: user-selectable) must be able to keep a goal entirely local. Sharing
  is opt-in per goal.

## 5. Keys, and why the link can carry one safely

The mechanism that makes an invitation link possible without breaking
zero-knowledge is the URL **fragment**.

A link looks like:

```
https://<app-host>/join#<goalId>.<inviteSecret>
```

Everything after the `#` is the **fragment**, and a browser **never sends the
fragment to a server** — it is stripped before the request goes out. So the
`inviteSecret` travels in the link and reaches the app, while the relay that
serves the same URL never sees it. This is how "share this document" links have
always worked, and it is what lets the relay stay blind.

**Fixed:**

- Each shared goal has its own **goal key** (AES-GCM), generated on the sharer's
  device and never leaving it in the clear.
- The goal's contents — its fields and its contributions — are encrypted with
  that key. The relay stores ciphertext and the metadata it needs to order and
  serve it (§9), and nothing else.
- The invite secret is **high-entropy** (≥128 bits) and is delivered **only** in
  the fragment.

## 6. The invitation link

**The mechanism is B: the link is an invitation, not the key.** The link carries
an invite *token*; it does not carry the goal key directly. Redeeming it takes
two things — the token, and an account — and only then is the goal key delivered,
wrapped to the recipient's own account. A link alone, with no sign-in, opens
nothing.

**The policy is A: anyone with the link can join.** There is no approval step and
no allowlist of emails. Whoever holds the link may redeem it.

**The control is expiry.** When the sharer makes a link, they **choose how long
it stays live** — a number and a unit, minutes, hours or days — the same
number-and-unit picker the notifications lead time already uses. While it is live,
anyone holding it can join — that is the whole point of A, and it is what makes
the link work for a message you send now and someone reads tomorrow. When it
expires it stops working, and the sharer **creates a new link**. The window is
what bounds the risk of a leaked link, and regenerating is the recovery: let the
old one lapse and send a fresh one. A live link can also be **revoked early** if
the sharer changes their mind, which expires it immediately.

*(B and A pull in different directions — B is cautious, A is open — and this doc
resolves them as: an **expiring, revocable, regenerable** link that anyone
holding it can redeem while it is live. It is deliberately **not single-use**:
the same link can be opened by more than one person, because the access model is
"anyone with the link", not "the one person I meant".)*

The flow:

```
Sharer                              Relay                    Recipient
------                              -----                    ---------
tap "Invite to this goal"
 generate inviteSecret (S)
 wrappedGoalKey = wrap(goalKey, S)
 POST /goals/:id/invites  ───────▶  store wrappedGoalKey
   (gets back inviteId)             under inviteId
 link = /join#<goalId>.<inviteId>.<S>
 send the link ─────────────────────────────────────────▶ opens the link
                                                          reads fragment in app
                                                          signs in (Google OAuth)
                                    ◀─────── POST /goals/:id/join {inviteId}
                                     returns wrappedGoalKey
                                                          unwrap with S → goalKey
                                                          re-wrap goalKey to own
                                                            account key; store it
                                     ◀─────── record membership
                                                          goal appears, synced

 later: the link expires on its own, or the sharer revokes it early.
 To add someone after that, the sharer makes a fresh link (one tap).
```

Notes:

- **The sign-in is the point of B.** It ties the goal to an account, which is
  what makes "remove this person" possible later (§8) — you can only cut access
  for someone you can identify.
- **Expiry.** An invite is live for the window the sharer chose when they made it
  (a number of minutes, hours or days). An expired invite is refused and the
  sharer is told to issue a new one.
- **Regenerate.** Making a new link is one tap, and it does not disturb the
  existing members or the goal's data — it mints a fresh invite beside the old
  one. The sharer can also **revoke** a live link early, which expires it
  immediately; both live and expired invites are listed so the state is visible.
- **Multi-use within the window.** While an invite is live, more than one person
  may redeem it (that is what "anyone with the link" means). Each redeem adds a
  member and wraps the goal key to that member's account.
- **Notice on join.** The sharer is told when someone joins, so a link that
  leaked is *visible* rather than silent — and they can revoke it on the spot.

### What the sharer sees

```
  Invite to this goal
  ────────────────────────────────
  Anyone with the link can join.

  Link stays live for
    [ 7 ]   [ days ▾ ]      ← minutes / hours / days

  [ Copy link ]   [ Share ]

  Live links
    · 7 days · created today      [ Cancel ]
  Past links
    · expired 2 days ago
```

## 7. Merging two copies

Two people editing offline is the normal case, not the exception, so the merge
rule is the heart of the design. It works because of a property the goal model
**already has**:

- **Contributions are append-only records with globally-unique ids**
  (`logic/goals.ts`, `newId` in `mutate.ts`). Two people adding money produce two
  new records, never an edit to a shared one. The merge is therefore a **set
  union by id** — and a union cannot lose an element. This is why a top-up can
  never vanish (anti-goal, §4).
- **The goal's own fields** (name, emoji, target, due, note) are the only mutable
  part, and they change rarely. These merge **last-writer-wins by the relay's
  monotonic `seq`** (the same cursor `BACKEND-SCHEMA.md` §3 already defines).
  Timestamps are never trusted for ordering — clocks disagree.
- **Removing a contribution** writes a **tombstone** (an id marked deleted)
  rather than dropping the row, so the deletion survives a union with a copy that
  still has it.

A member whose local revision was superseded is **told**, rather than silently
overwritten — the same courtesy the single-user sync design already calls for.

## 8. Membership, removing someone, and re-keying

- A shared goal has a **member list**. Each member's copy of the goal key is
  stored wrapped to *their* account key, so the relay never holds a usable key.
- **There is a member cap, and the relay enforces it.** Proposed: **10 members**
  per goal. Two is the common case, but a household or a family saving for a
  holiday is four or five, so a cap of 2 would block a real use. Ten bounds the
  two costs that grow with members:
  - **Re-key cost.** Removing a member re-encrypts the goal and re-wraps the key
    for every *remaining* member, so a removal is O(members) crypto work. Ten
    keeps that trivial; an uncapped list turns a join/leave loop into repeated
    re-keying.
  - **Abuse surface.** Every member is a writer into every other member's device.
    A cap keeps the number of writers bounded.
- **The cap is enforced on the relay, not only in the UI.** A client-side cap is a
  suggestion; the other member does not control the client. The relay is the one
  party an attacker does not control, so every limit that matters lives there
  (§9).
- **Removing a member is a re-key, not a row deletion.** The removed person knows
  the current goal key; hiding their row would leave them able to read everything
  pushed afterwards. So removal: generates a **new goal key**, re-encrypts the
  goal, re-wraps the new key for each *remaining* member, and rotates the relay's
  stored ciphertext. This is the only honest way to honour "remove this person"
  (anti-goal, §4), and it must be stated in the UI so the cost is understood.
- **Leaving** is the same operation from the other side, and the leaver's key
  copy is deleted.
- **Losing all keys loses the goal.** If every device holding the goal key is
  lost, the ciphertext on the relay is unrecoverable. This is inherent to
  zero-knowledge and must be said plainly (the same trade-off
  `BACKEND-SCHEMA.md` §5 already accepts for the vault).

## 9. The relay

A deliberately dumb relay, so there is almost nothing to get wrong:

- **Cloudflare Worker + KV (or D1).** Free tier: 100,000 requests/day, no
  per-second limit (`AGENTS.md`, verified). Ample for this.
- **Stores only:** ciphertext, an id, a monotonic `seq`, a `base_seq`, sizes, and
  membership rows (account ids). It **never** stores a plaintext field.
- **Endpoints (proposal):**

  | Method | Path | Does |
  |---|---|---|
  | `POST` | `/goals` | create a shared goal (first ciphertext revision) |
  | `GET` | `/goals/:id` | fetch the latest revision metadata |
  | `POST` | `/goals/:id/revisions` | push a revision (`ciphertext`, `base_seq`) |
  | `GET` | `/goals/:id/revisions?since=seq` | pull revisions newer than a cursor |
  | `POST` | `/goals/:id/invites` | create an invite (stores `wrappedGoalKey` under an id) |
  | `POST` | `/goals/:id/join` | redeem an invite; returns the wrapped key; records membership |
  | `DELETE` | `/goals/:id/invites/:inviteId` | revoke a pending invite |
  | `DELETE` | `/goals/:id/members/:memberId` | remove a member (client re-keys) |

- The tables this implies are written out in `docs/BACKEND-SCHEMA.md` §10.

### The relay enforces the limits — the client's cap is a suggestion

A member is a **writer into every other member's device**. The relay is the only
party an attacker does not control, so it is where the limits that matter are
enforced, not the client:

| Limit | Proposed value | Stops |
|---|---|---|
| Members per goal | **10** | unbounded re-key cost; an unbounded set of writers |
| Invites per goal | a small number live at once | invite spam; join/leave loops |
| Revisions accepted per goal, per minute | a modest rate | a top-up flood from one member |
| Revision size (`ciphertext`) | a few hundred KB | a huge blob slowing the peer's load |
| Contributions per goal | a few thousand | unbounded growth in the peer's dataset |

The relay rejects anything over a limit with a plain error; the client shows it.
These are **defence in depth**, not the only guard — the client also refuses what
it can, but a client-side cap alone is not a control, because the other member's
client is not ours.

**One client-side gap this feature makes reachable:** `AppState.apply()`
(`src/state/AppState.tsx`) calls `saveData(...)` and **ignores its return value**.
`saveData` returns `false` when the store rejects the write (a full quota, Safari
private mode), so the change shows on screen and is **silently lost on reload**.
Today only the user's own data can fill the quota; a shared goal lets *another
person's* writes fill it, and the loss is invisible. The fix is to check the
return and surface it — the same check `AppState.tsx` already makes at one other
call site (line 872). This is a pre-existing bug, called out here because this
feature makes it reachable; see §17.

## 10. The join entry point (a real piece of work)

There is **no router** today: navigation is a push/pop stack
(`app/src/state/nav.tsx`), and the app has no idea what a URL means. A `/join#…`
link therefore needs a small **entry point**:

- On open, the app reads `location.hash`; if it is a join link, it starts the
  join flow instead of the normal first screen.
- If the visitor has no app/account yet, the same URL shows a small page telling
  them to install Allfold and sign in — the link is not wasted, it is held until
  they can use it.
- Once joined, the goal appears in the Budgets tab (where goals already live)
  marked as shared, and the fragment is cleared from the URL so a reload does not
  re-trigger the join.

This is small but it is not free, and it is the one part of the feature that is
invisible in the current architecture, so it is called out as its own task.

## 11. Where a shared goal lives

- The shared goal is its **own synced object**, held beside the local ledger
  blob — not inside `allfold.data.v1`. The local blob keeps a lightweight
  **reference** (the goal id and its membership) so the Budgets tab can list it
  without the relay being reachable.
- On the sharer's device the goal is ordinary local data until it is shared;
  sharing is what creates the remote copy.
- A shared goal's figures are **derived, never synced** — the bar and the total
  are recomputed from the contributions on each device, exactly as a local goal's
  are (`logic/goals.ts`), so two devices cannot disagree about a total.
- **Sync-off users are unaffected.** With sync set to "never", a goal simply
  cannot be shared; nothing else changes, and the app never contacts the relay.

## 12. Security and privacy

- **Zero-knowledge holds.** The relay sees ids, counters, sizes and ciphertext.
  The goal key is wrapped to each member's account and is delivered wrapped; the
  relay can open none of it.
- **The link is a credential.** It is treated as one: high-entropy secret, short
  expiry, revocable, and a notice when it is used. This is stated in the UI where
  the link is created, in plain words.
- **The fragment is not logged.** The secret never reaches a server; the join
  page must not echo the fragment into analytics, logs or a referrer header.
- **Removal re-keys.** See §8 — the one place a naive design leaks.
- **No new third-party scripts.** Locked: none anywhere. The relay is our own
  Worker, not a vendor SDK.

## 13. Left to the builder

Sensible calls a competent builder can settle without the owner:

- The crypto library — the platform **WebCrypto** API (no dependency), with the
  envelope shape mirroring `BACKEND-SCHEMA.md` §5 so it is shared with Phase 11.
- Invite-secret length and encoding (target ≥128 bits, URL-safe).
- The expiry picker — reuse the number-and-unit control the notifications lead
  time already uses, so the two read the same. Bounds on the number (a minimum of
  a minute; a maximum of, say, 30 days).
- Relay hosting details (Worker + KV vs D1), and the exact `seq` allocation.
- The join screen's copy and layout, following the existing sheet/screen
  conventions.
- How a shared goal is badged in the Budgets list ("Shared" pill, member
  avatars), matching existing list conventions.

## 14. Risks

| Risk | Mitigation |
|---|---|
| Invite link leaks | The window the sharer set bounds it; revoke early; join notice; regenerate a fresh link (§6) |
| All keys lost → goal unrecoverable | Inherent to zero-knowledge; stated in UI (§8) |
| Relay unavailable | Offline-first: both copies keep working; sync resumes on reconnect |
| Public links abused | Relay-enforced limits: members, invites, revision rate and size (§9) |
| A member floods a peer's device | Relay rate/size caps; contribution cap; `CappedList` on render (§9) |
| Merge bug loses a top-up | Set-union of append-only records by id; tombstones (§7) |
| A full quota silently drops an edit | Check `saveData`'s return in `apply` (§17) — pre-existing, fix separately |
| Free-tier limits exceeded | 100k req/day is far above this feature's need (§9) |

## 15. Success criteria

- Two people, two accounts, two devices: one creates a goal, shares a link, the
  other joins, and **both see the same bar** with each other's top-ups.
- Both add money **offline**; when both are online, **neither top-up is lost**.
- The relay's stored bytes are **ciphertext only** — verified by inspecting what
  the Worker holds.
- Removing a member **actually** cuts their access (they can no longer read new
  revisions).
- A sync-off user can keep a goal local and is never contacted by the relay.
- **The relay refuses** a join past the member cap, and a revision past the rate
  or size limit, with a plain error the client shows.

## 16. Open questions for the owner

1. **Default expiry window** — the sharer picks minutes, hours or days. What does
   the picker open on? (Proposed: **7 days**, the common case for "I'll send this
   to my partner".)
2. **Member cap** — proposed **10** (§8). Confirm the number, or set another.
3. **Account model** — this feature needs sign-in (Phase 9 auth). Does it wait
   for the full Phase 9, or does a minimal "sign in to share" ship first?

## 17. A pre-existing bug this feature makes reachable

Not part of the shared-goal work, but surfaced by it, and worth fixing on its own:

**`AppState.apply()` ignores whether the save succeeded.**
(`src/state/AppState.tsx`)

```
const result = op(loaded);
if (result.ok) {
  saveData(kv, result.data);   // return value dropped
  setLoaded(result.data);
  ...
}
```

`saveData` (`logic/store.ts`) returns `false` when the store rejects the write —
a full `localStorage` quota, or Safari in private mode, which exposes the store
but throws on write. Because the return is dropped, the UI updates and the change
is **silently lost on the next load**: the user sees their edit succeed and then
finds it gone. There is no error, no notice, and nothing on screen to explain it.

The same file already checks the return at one other call site (line 872), so the
pattern and the handling both exist — `apply` just does not use them.

**Why this matters for shared goals:** the quota is a fixed budget, and a shared
goal is a channel through which *another person's* writes spend it. Without the
check, a member filling the quota makes the other member's edits vanish without a
word — the worst possible failure for a shared savings goal.

**The fix (its own change, not part of this feature):** check `saveData`'s return
in `apply`; on `false`, surface a plain message ("Could not save — storage is
full") and do not pretend the change landed. A test can pin it with a store whose
`set` throws.
