/* Allfold — one sync, as a pure sequence of steps.

   `logic/sync.ts` decides what to do given a cursor and the server's answer;
   this module is the *sequence* around it — create a vault or unlock one, pull
   what is newer, then push what is unsent. Every I/O is a port, so the whole
   flow is tested with fakes and no network, and the caller (AppState) supplies
   the real ones.

   The rules it keeps, each of which is a way to lose data if broken:

   - **Nothing is written to the server before the local copy is safe.** The push
     happens last, after a pull has been applied.
   - **A pull only replaces the dataset with the newest revision**, and only after
     it decrypts. A revision that will not open stops the run; it never leaves a
     half-applied ledger behind.
   - **A superseded change is reported, not swallowed.** Under Option A the server
     wins, so the user is told their unsent edit was replaced rather than finding
     it gone. */

import type { EncryptedBlob, VaultRecord } from './vault.ts';
import type { StoredRevision } from './sync.ts';
import { markDirty, planPull, recordPull, recordPush, type SyncState } from './sync.ts';
import type { BlobAppend, BlobRead, VaultRead, VaultWrite } from './syncClient.ts';

export interface SyncPorts {
  readVault: () => Promise<VaultRead>;
  writeVault: (vault: VaultRecord) => Promise<VaultWrite>;
  readBlobs: (since: number) => Promise<BlobRead>;
  appendBlob: (blob: EncryptedBlob) => Promise<BlobAppend>;
  createVault: (passphrase: string) => Promise<{ vault: VaultRecord; dataKey: Uint8Array }>;
  unlockVault: (vault: VaultRecord, passphrase: string) => Promise<Uint8Array>;
  sealBlob: (dataKey: Uint8Array, plaintext: Uint8Array, baseSeq: number) => Promise<EncryptedBlob>;
  openBlob: (dataKey: Uint8Array, blob: EncryptedBlob) => Promise<Uint8Array>;
}

export type SyncResult =
  /** The device applied a newer revision. `data` replaces the local ledger. */
  | { type: 'pulled'; data: Uint8Array; state: SyncState; superseded: boolean }
  /** Nothing newer on the server, and either nothing to push or a push landed. */
  | { type: 'pushed'; state: SyncState }
  | { type: 'up-to-date'; state: SyncState }
  /** A vault exists and this device cannot open it without the passphrase. */
  | { type: 'needs-passphrase' }
  | { type: 'error'; error: string; state: SyncState };

/** The device's own unsent state: what the caller must carry between runs. */
export interface SyncLocal {
  state: SyncState;
  /** The dataset bytes, as they are on this device right now. */
  plaintext: Uint8Array;
  /** True when the local ledger changed since the last push. */
  dirty: boolean;
}

/** Run one sync.

    `passphrase` is only needed to create the vault on the first device, or to
    open an existing one on a second device. Once a vault is open in this session
    the caller may pass the data key instead, so the passphrase is not held for
    longer than the operation that needs it. */
export async function runSync(
  ports: SyncPorts,
  local: SyncLocal,
  opts: { passphrase?: string; dataKey?: Uint8Array },
): Promise<SyncResult> {
  const remote = await ports.readVault();
  if (!remote.ok) return { type: 'error', error: remote.error, state: local.state };

  let dataKey = opts.dataKey;
  let state = local.state;

  if (!remote.vault) {
    // Nothing on the server: this device founds the vault.
    if (!opts.passphrase) return { type: 'needs-passphrase' };
    let made;
    try {
      made = await ports.createVault(opts.passphrase);
    } catch (err) {
      return { type: 'error', error: messageOf(err, 'The vault could not be created.'), state };
    }
    const written = await ports.writeVault(made.vault);
    if (!written.ok) return { type: 'error', error: written.error, state };
    dataKey = made.dataKey;
    state = { ...state, vaultCreatedAt: made.vault.createdAt };
  } else if (!dataKey) {
    if (!opts.passphrase) return { type: 'needs-passphrase' };
    try {
      dataKey = await ports.unlockVault(remote.vault, opts.passphrase);
    } catch {
      return { type: 'error', error: 'That passphrase does not open this account.', state };
    }
    state = { ...state, vaultCreatedAt: remote.vault.createdAt };
  }

  // ---- pull ---------------------------------------------------------------
  const pulled = await ports.readBlobs(state.lastSeq);
  if (!pulled.ok) return { type: 'error', error: pulled.error, state };

  const action = planPull(
    { lastSeq: state.lastSeq },
    pulled.revisions,
    { baseSeq: state.lastSeq, dirty: local.dirty },
  );

  if (action.type === 'pull' || action.type === 'pull-superseded') {
    const newest = action.revisions[action.revisions.length - 1] as StoredRevision;
    let data: Uint8Array;
    try {
      data = await ports.openBlob(dataKey, newest);
    } catch {
      return {
        type: 'error',
        error: 'The newest copy could not be opened. Its passphrase may have changed.',
        state,
      };
    }
    return {
      type: 'pulled',
      data,
      state: recordPull(state, newest.seq),
      superseded: action.type === 'pull-superseded',
    };
  }

  // ---- push ---------------------------------------------------------------
  if (!local.dirty) return { type: 'up-to-date', state };

  let blob: EncryptedBlob;
  try {
    blob = await ports.sealBlob(dataKey, local.plaintext, state.lastSeq);
  } catch (err) {
    return { type: 'error', error: messageOf(err, 'The ledger could not be sealed.'), state };
  }
  const appended = await ports.appendBlob(blob);
  if (appended.ok) return { type: 'pushed', state: recordPush(state, appended.seq) };
  if (appended.conflict) {
    // Someone else wrote between our pull and our push. The honest answer is to
    // pull again on the next run rather than retry blindly over their revision.
    return { type: 'error', error: appended.error, state: markDirty(state) };
  }
  return { type: 'error', error: appended.error, state };
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
