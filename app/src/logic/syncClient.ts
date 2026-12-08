/* Allfold — the sync client: the only file that talks to the sync server.

   `logic/sync.ts` decides *what* to do and returns a plan; this module carries
   the plan over the wire and nothing else. It is deliberately thin, because the
   interesting cases (a diverged device, a stale cursor) live in the pure module
   and are tested there.

   The server surface is the four operations `docs/SYNC.md` specifies and no
   more. It is a zero-knowledge store: it holds a `VaultRecord` and a list of
   `EncryptedBlob`s, and cannot open either.

   `fetch` is a parameter rather than a global so the tests drive it with a fake
   and never touch the network — the same shape as `driveBackup.ts`. */

import type { EncryptedBlob, VaultRecord } from './vault.ts';
import type { StoredRevision } from './sync.ts';

/** Where the server is. Read from the build so a deployment is one environment
    variable rather than a code change, and absent in a build that has none. */
export const SYNC_URL: string =
  (typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_SYNC_URL : undefined) ?? '';

export function syncConfigured(): boolean {
  return SYNC_URL !== '';
}

export interface SyncCall {
  /** The Google access token, already refreshed by the caller. */
  token: string;
  /** The server root, no trailing slash. Defaults to `SYNC_URL`. */
  baseUrl?: string;
  /** Injected so a test can answer without a network. */
  fetchImpl?: typeof fetch;
}

export type VaultRead = { ok: true; vault: VaultRecord | null } | { ok: false; error: string };
export type VaultWrite = { ok: true } | { ok: false; error: string };
export type BlobRead = { ok: true; revisions: StoredRevision[] } | { ok: false; error: string };
export type BlobAppend =
  | { ok: true; seq: number }
  /** The server's head moved past our `baseSeq`; pull and re-apply. */
  | { ok: false; error: string; conflict: true; headSeq: number }
  | { ok: false; error: string; conflict?: false };

/** One place that turns a failed response into a sentence, so four call sites
    cannot disagree about what a 401 means. */
function failure(status: number): string {
  if (status === 401 || status === 403) return 'Your Google session has expired. Sign in again.';
  if (status === 413) return 'This ledger is too large for the sync server.';
  if (status === 429) return 'The sync server is busy. Try again in a moment.';
  if (status >= 500) return 'The sync server could not be reached.';
  return `The sync server refused the request (${status}).`;
}

function root(call: SyncCall): string {
  return (call.baseUrl ?? SYNC_URL).replace(/\/+$/, '');
}

function doFetch(call: SyncCall): typeof fetch {
  return call.fetchImpl ?? fetch;
}

/** The user's vault record, or `null` when they have never set one up. */
export async function readVault(call: SyncCall): Promise<VaultRead> {
  try {
    const res = await doFetch(call)(`${root(call)}/vault`, {
      headers: { Authorization: `Bearer ${call.token}` },
    });
    if (res.status === 404) return { ok: true, vault: null };
    if (!res.ok) return { ok: false, error: failure(res.status) };
    return { ok: true, vault: (await res.json()) as VaultRecord };
  } catch {
    return { ok: false, error: 'The sync server could not be reached.' };
  }
}

/** Create or replace the vault record. The server refuses one that already
    exists under a different `createdAt`, so a second device cannot clobber a
    vault the user has data sealed under. */
export async function writeVault(call: SyncCall, vault: VaultRecord): Promise<VaultWrite> {
  try {
    const res = await doFetch(call)(`${root(call)}/vault`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${call.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(vault),
    });
    if (res.status === 409) return { ok: false, error: 'This account already has a vault.' };
    if (!res.ok) return { ok: false, error: failure(res.status) };
    return { ok: true };
  } catch {
    return { ok: false, error: 'The sync server could not be reached.' };
  }
}

/** Every revision newer than `since`, oldest first. */
export async function readBlobs(call: SyncCall, since: number): Promise<BlobRead> {
  try {
    const res = await doFetch(call)(`${root(call)}/blobs?since=${Math.max(0, Math.floor(since))}`, {
      headers: { Authorization: `Bearer ${call.token}` },
    });
    if (!res.ok) return { ok: false, error: failure(res.status) };
    const body = (await res.json()) as { revisions?: StoredRevision[] };
    return { ok: true, revisions: Array.isArray(body.revisions) ? body.revisions : [] };
  } catch {
    return { ok: false, error: 'The sync server could not be reached.' };
  }
}

/** Append one revision. A stale `baseSeq` is reported as a conflict rather than
    an error, because the answer is a pull, not a retry in place. */
export async function appendBlob(call: SyncCall, blob: EncryptedBlob): Promise<BlobAppend> {
  try {
    const res = await doFetch(call)(`${root(call)}/blobs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${call.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(blob),
    });
    if (res.status === 409) {
      const body = (await res.json().catch(() => ({}))) as { headSeq?: unknown };
      const headSeq = typeof body.headSeq === 'number' && Number.isFinite(body.headSeq) ? body.headSeq : 0;
      return {
        ok: false,
        conflict: true,
        headSeq,
        error: 'Another device saved first. Pulling its version.',
      };
    }
    if (!res.ok) return { ok: false, error: failure(res.status) };
    const body = (await res.json()) as { seq?: unknown };
    // Same rule as `isSeq` in `sync.ts`: a cursor position is a non-negative
    // integer, and a server that says otherwise is not reporting a position.
    if (typeof body.seq !== 'number' || !Number.isInteger(body.seq) || body.seq < 0) {
      return { ok: false, error: 'The sync server returned no revision number.' };
    }
    return { ok: true, seq: body.seq };
  } catch {
    return { ok: false, error: 'The sync server could not be reached.' };
  }
}
