/* Allfold — the sync protocol, as pure logic.

   Option A from `docs/BACKEND-SCHEMA.md` §4: the unit of sync is the whole
   dataset, and a concurrent change is resolved last-write-wins. That is the
   honest choice for this app — one person, usually one device at a time — and
   `baseSeq` is carried now so Option B (per-row merge) can be added later
   without a migration.

   This module decides *what* to do and returns a plan. It performs no network
   call and touches no storage: the caller executes the plan. That is what makes
   the interesting cases — a diverged device, a stale cursor, a first sign-in —
   testable without a server.

   The server is assumed to offer three operations, and nothing else:

     GET  /vault            → the VaultRecord, or 404 if the user has none
     PUT  /vault            → store a VaultRecord
     GET  /blobs?since=N    → every blob with seq > N, oldest first
     POST /blobs            → append one blob; rejects if baseSeq is stale

   That is the whole surface. The server cannot read any of it. */

import type { EncryptedBlob } from './vault.ts';

/** A revision as the server holds it: the blob plus the sequence number the
    server assigned. `seq` is the sync cursor — clients ask for everything newer
    than the last one they saw, and no timestamp is trusted for ordering. */
export interface StoredRevision extends EncryptedBlob {
  seq: number;
}

/** What a client knows about its own position. */
export interface SyncCursor {
  /** The last seq this device has successfully applied. 0 means nothing yet. */
  lastSeq: number;
}

/** What the client should do next. Exactly one of these. */
export type SyncAction =
  /** Nothing on the server is newer than what this device has. */
  | { type: 'up-to-date' }
  /** Server revisions to apply, oldest first. The client decrypts and stores
      the last one and moves `lastSeq` to its `seq`. */
  | { type: 'pull'; revisions: StoredRevision[] }
  /** Two devices changed from the same base and the server holds a revision
      this device has not seen. Under Option A the newer push wins, so the
      client applies the server's and its own unsent change is superseded. */
  | { type: 'pull-superseded'; revisions: StoredRevision[]; supersededBaseSeq: number };

/** Whether a sequence number is usable as a cursor position.

    `seq` and `baseSeq` arrive from the server, which is untrusted under
    zero-knowledge sync. A non-integer or negative value would corrupt the cursor
    rather than the data — `NaN` compares false against everything, so a revision
    carrying it is silently filtered as "not fresh"; `Infinity` propagates through
    `recordPull`'s `Math.max` and wedges the cursor permanently, so the device
    never pulls again. Both are cheap to refuse here. */
function isSeq(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0;
}

/** Decide what to pull. Pure: it is given the server's answer and says what it
    means.

    `revisions` is whatever the server returned for `since: cursor.lastSeq`. A
    server that returns nothing means the device is current. A server that
    returns revisions this device already has (a buggy or replaying server) is
    filtered rather than trusted, so a cursor can only move forward. Revisions
    whose `seq` or `baseSeq` is not a usable number are dropped for the same
    reason: they cannot be applied or ordered, and letting one through would
    corrupt the cursor rather than the data.

    `local` describes this device's own unsent work. A supersede can only happen
    when there *is* unsent work — `dirty` — because a device with nothing pending
    is simply behind and pulling is not a conflict. Requiring it is what stops an
    ordinary pull being reported as a lost edit. */
export function planPull(
  cursor: SyncCursor,
  revisions: readonly StoredRevision[],
  local: { baseSeq: number; dirty: boolean },
): SyncAction {
  const fresh = revisions
    .filter((r) => isSeq(r.seq) && isSeq(r.baseSeq))
    .filter((r) => r.seq > cursor.lastSeq)
    .sort((a, b) => a.seq - b.seq);

  if (fresh.length === 0) return { type: 'up-to-date' };

  // The device has an unsent change built on a revision the server has since
  // moved past. Under Option A the server wins; detecting it here (rather than
  // after applying) lets the caller warn before overwriting anything.
  const superseded = local.dirty
    && local.baseSeq > 0
    && fresh.some((r) => r.baseSeq >= local.baseSeq);
  if (superseded) {
    return { type: 'pull-superseded', revisions: fresh, supersededBaseSeq: local.baseSeq };
  }
  return { type: 'pull', revisions: fresh };
}

/** Whether a local change should be pushed.

    A device pushes when it has changed since the last revision it pushed. The
    caller tracks `dirty` (set by any mutation) rather than this module reading
    the store — that keeps this pure. */
export function shouldPush(opts: {
  dirty: boolean;
  /** Sync is off: the user chose "never sync", so nothing ever leaves. */
  syncEnabled: boolean;
}): boolean {
  return opts.syncEnabled && opts.dirty;
}

/** The result of pushing, as the server reports it. */
export type PushOutcome =
  | { type: 'accepted'; seq: number }
  /** The server refused because its head moved past our `baseSeq`. The caller
      must pull and re-apply before trying again. */
  | { type: 'conflict'; headSeq: number };

/** What to do after a refused push. Under Option A the server wins, so the
    client pulls, and only then may push again — on top of the revision it just
    took. */
export function afterConflict(outcome: PushOutcome): 'pull-then-retry' | 'accepted' {
  return outcome.type === 'conflict' ? 'pull-then-retry' : 'accepted';
}

/** A local dataset's sync state, as persisted beside the blob. Kept out of the
    dataset itself so a backup and a sync cursor cannot be confused, and so
    turning sync off and on again does not lose the cursor. */
export interface SyncState {
  /** The user's choice. Absent means never synced. */
  enabled: boolean;
  /** The vault this device is bound to, if any. */
  vaultCreatedAt?: string;
  /** The last server revision applied. */
  lastSeq: number;
  /** True when there are local changes not yet pushed. */
  dirty: boolean;
}

export const INITIAL_SYNC_STATE: SyncState = { enabled: false, lastSeq: 0, dirty: false };

/** Read a persisted sync state defensively. A corrupt value must not stop the
    app opening, and must not accidentally enable sync — so anything unreadable
    falls back to "off". */
export function parseSyncState(raw: unknown): SyncState {
  if (!raw || typeof raw !== 'object') return { ...INITIAL_SYNC_STATE };
  const r = raw as Record<string, unknown>;
  const lastSeq = typeof r.lastSeq === 'number' && Number.isFinite(r.lastSeq) && r.lastSeq >= 0
    ? Math.floor(r.lastSeq)
    : 0;
  return {
    // Only a literal `true` enables sync. A truthy string or a 1 does not,
    // because enabling sync by accident is the one failure that leaks data.
    enabled: r.enabled === true,
    vaultCreatedAt: typeof r.vaultCreatedAt === 'string' ? r.vaultCreatedAt : undefined,
    lastSeq,
    dirty: r.dirty === true,
  };
}

/** Mark the state dirty after a local mutation. Pure. */
export function markDirty(state: SyncState): SyncState {
  return state.dirty ? state : { ...state, dirty: true };
}

/** Record a successful pull. The cursor only ever moves forward.

    A `seq` that is not a usable number is ignored rather than stored: `Math.max`
    would propagate `NaN` (making every later comparison false) or `Infinity`
    (wedging the cursor for good), and neither is a position the server actually
    reported. */
export function recordPull(state: SyncState, appliedSeq: number): SyncState {
  if (!isSeq(appliedSeq)) return { ...state, dirty: false };
  return { ...state, lastSeq: Math.max(state.lastSeq, appliedSeq), dirty: false };
}

/** Record a successful push: the device is now at `seq` and clean. Refuses a
    `seq` it cannot use, for the same reason as `recordPull`. */
export function recordPush(state: SyncState, seq: number): SyncState {
  if (!isSeq(seq)) return { ...state, dirty: false };
  return { ...state, lastSeq: Math.max(state.lastSeq, seq), dirty: false };
}
