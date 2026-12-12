/* Allfold — backup and restore.

   A backup is the app's own dataset written out as a file, and restoring one puts
   it back. It is the mirror of `logic/import.ts`, and the two are deliberately
   opposite: import reads a *foreign* file (a bank's CSV) and turns it into
   transactions, adding rows to a ledger; a backup is *our* file, in our own
   shape, and restoring it replaces the whole dataset rather than merging into it.

   The payload is exactly the blob the app already keeps under `allfold.data.v1`,
   produced by the same `toStored`/`parseStored` round-trip every save and load
   already uses. So a backup cannot drift from the storage format — it *is* the
   storage format. Around it sits a small envelope naming the app and the format
   version, so a stray JSON file (or a JSON *export* from another app, which
   import handles) is refused rather than read as a ledger.

   The envelope carries a `format` number on purpose: phase 11 adds a passphrase,
   and an encrypted file is a new format rather than a change to this one, so an
   old backup keeps restoring.

   **Two formats ship.** `format: 1` is plain JSON — exactly as private as the
   device it is saved to. `format: 2` is sealed under a passphrase: Argon2id
   derives a key, AES-GCM seals the payload, and the file is then safe to email or
   drop in cloud storage. An encrypted file holds a `vault` (salt, KDF parameters
   and the wrapped data key) in clear, because the key must be derivable from the
   passphrase alone; see `vault.ts` for why that gives nothing away.

   The sealed payload is the *plain* envelope, so decryption feeds `readBackup`
   rather than a second validator. One reader means the two formats cannot drift
   apart about what a valid dataset is. */

import {
  fromStored, parseStored, toStored,
  type LoadedData, type StoredData,
} from './store.ts';
import { BACKUP_PARAMS } from './argon2.ts';
import {
  createVault, decrypt, encrypt, fromBase64, toBase64, unlockVault,
  type VaultRecord,
} from './vault.ts';

/** The envelope's marker, so a random JSON file is not mistaken for a backup. */
export const BACKUP_TYPE = 'allfold-backup';

/** The envelope's discriminator, from a file that may predate the rename of the
    key from `kind` to `type`. Every backup already on a user's disk carries the
    old key, so reading only the new one would refuse every one of them. */
function envelopeType(env: { type?: unknown; kind?: unknown }): unknown {
  return env.type ?? env.kind;
}

/** A plain backup: JSON, unencrypted. */
export const BACKUP_FORMAT = 1;

/** An encrypted backup: the payload sealed under a passphrase-derived key. A new
    format rather than a change to format 1, so a plain file written by an older
    build keeps restoring. */
export const BACKUP_FORMAT_ENCRYPTED = 2;

/** The largest file this app will parse as a backup, in characters of text.

    A cap exists because `JSON.parse` runs before any validation and the whole
    text is held twice (the string and the parsed tree), so a huge file stalls or
    kills the tab before the app can say why. A real backup is one person's
    ledger — the demo's own is a few hundred kilobytes — so 64 MB is far above any
    legitimate file and far below what would exhaust a phone. */
export const MAX_BACKUP_CHARS = 64 * 1024 * 1024;

export interface BackupEnvelope {
  app: 'Allfold';
  type: typeof BACKUP_TYPE;
  format: number;
  /** When the file was written, ISO-8601. Informational — the data carries its
      own dates, and nothing reads this to decide anything. */
  savedAt: string;
  data: StoredData;
}

/** A format-2 file. The vault travels in clear because the data key has to be
    derivable from the passphrase alone; it holds neither the passphrase nor the
    key itself. */
export interface EncryptedBackupEnvelope {
  app: 'Allfold';
  type: typeof BACKUP_TYPE;
  format: typeof BACKUP_FORMAT_ENCRYPTED;
  savedAt: string;
  vault: VaultRecord;
  /** Base64 of nonce || ciphertext+tag — the sealed *plain* envelope. */
  ciphertext: string;
}

/** A dataset to back up. `FinanceData` — what a screen holds — is this shape:
    `transfers` and `trades` may be absent, because a snapshot from before they
    existed has none. Taken from `toStored` so the two cannot drift. */
export type BackupSource = Parameters<typeof toStored>[0];

/** How much is in a dataset, for the "what will be saved / replaced" summary. */
export interface BackupCounts {
  wallets: number;
  accounts: number;
  holdings: number;
  transactions: number;
  transfers: number;
  trades: number;
  budgets: number;
  planned: number;
  invoices: number;
  goals: number;
}

export function backupCounts(data: BackupSource): BackupCounts {
  return {
    wallets: data.wallets.length,
    accounts: data.accounts.length,
    holdings: data.holdings.length,
    transactions: data.transactions.length,
    transfers: (data.transfers ?? []).length,
    trades: (data.trades ?? []).length,
    budgets: data.budgets.length,
    planned: data.planned.length,
    invoices: (data.invoices ?? []).length,
    goals: (data.goals ?? []).length,
  };
}

/** The file's contents: the dataset in its stored shape, wrapped in the envelope. */
export function buildBackup(data: BackupSource, savedAt: Date = new Date()): string {
  const envelope: BackupEnvelope = {
    app: 'Allfold',
    type: BACKUP_TYPE,
    format: BACKUP_FORMAT,
    savedAt: savedAt.toISOString(),
    data: toStored(data),
  };
  return JSON.stringify(envelope, null, 2);
}

export type ReadBackupResult =
  | { ok: true; data: LoadedData; savedAt: string }
  | { ok: false; error: string };

/** Read a backup file's contents back into a dataset.

    Every failure is named rather than thrown, because the caller is a screen that
    has to tell the user *why* the file it chose will not restore — a wrong file,
    a newer format, or a damaged payload are three different things to say. The
    payload goes through `parseStored`, the same validator the app applies to its
    own stored blob, so a backup is held to the standard the app already trusts. */
export function readBackup(text: string): ReadBackupResult {
  if (text.length > MAX_BACKUP_CHARS) {
    return { ok: false, error: 'That file is too large to be an Allfold backup.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not readable as JSON.' };
  }
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'That file is not an Allfold backup.' };
  }
  const env = raw as Partial<BackupEnvelope> & { kind?: unknown };
  if (envelopeType(env) !== BACKUP_TYPE) {
    return { ok: false, error: 'That file is not an Allfold backup. To import transactions from another app, use Import.' };
  }
  if (env.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'That backup was written by a different version of Allfold, which this build cannot read.' };
  }
  const stored = parseStored(env.data);
  if (!stored) {
    return { ok: false, error: 'That backup is damaged, or holds nothing the app can read.' };
  }
  return {
    ok: true,
    data: fromStored(stored),
    savedAt: typeof env.savedAt === 'string' ? env.savedAt : '',
  };
}

/* ---------------------------------------------------- encrypted backups ----- */

/** The additional data an encrypted backup's tag covers.

    `savedAt` and the format live *outside* the ciphertext so the file is readable
    enough to be identified, which makes them rewritable by anyone holding it. They
    are not secrets, but a file that claims to be from a date it is not is a lie
    worth catching, so both are bound to the tag. Canonical and ordered, so the
    bytes are stable. */
function backupAad(savedAt: string): Uint8Array {
  return new TextEncoder().encode(`allfold-backup-v2\n${savedAt}`);
}

/** Write an encrypted backup. Async because Argon2id derivation is, and slow
    enough (~0.4s) that the screen keeps its button disabled while it runs.

    The payload sealed is the *plain* envelope, so `readEncryptedBackup` can hand
    the decrypted bytes straight to `readBackup`. One validator, two formats. */
export async function buildEncryptedBackup(
  data: BackupSource,
  passphrase: string,
  savedAt: Date = new Date(),
  /** KDF cost overrides. Defaults to `BACKUP_PARAMS` (8 MiB x 1, ~0.4s) rather
      than Argon2's full cost, because a backup is a tap the user waits on; tests
      override it further so a case costs nothing. */
  kdfOverrides: Partial<Omit<VaultRecord['kdfParams'], 'salt'>> = BACKUP_PARAMS,
): Promise<string> {
  const at = savedAt.toISOString();
  // The plain envelope, built by the same function that writes format 1, so the
  // two formats cannot disagree about what a backup contains.
  const plain = buildBackup(data, savedAt);
  const { vault, dataKey } = await createVault(passphrase, kdfOverrides);
  const sealed = await encrypt(dataKey, new TextEncoder().encode(plain), backupAad(at));
  const envelope: EncryptedBackupEnvelope = {
    app: 'Allfold',
    type: BACKUP_TYPE,
    format: BACKUP_FORMAT_ENCRYPTED,
    savedAt: at,
    vault,
    ciphertext: toBase64(sealed),
  };
  return JSON.stringify(envelope, null, 2);
}

/** What a backup file is, before any passphrase is asked for.

    Restore has to know whether to prompt for a passphrase, so this reads only the
    envelope and never decrypts. A file that is not a backup at all is reported as
    such here rather than after a 2-second key derivation. */
export type BackupType =
  | { type: 'plain'; savedAt: string }
  | { type: 'encrypted'; savedAt: string }
  | { type: 'invalid'; error: string };

export function inspectBackup(text: string): BackupType {
  if (text.length > MAX_BACKUP_CHARS) {
    return { type: 'invalid', error: 'That file is too large to be an Allfold backup.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { type: 'invalid', error: 'That file is not readable as JSON.' };
  }
  if (!raw || typeof raw !== 'object') {
    return { type: 'invalid', error: 'That file is not an Allfold backup.' };
  }
  const env = raw as Partial<EncryptedBackupEnvelope> & { kind?: unknown };
  if (envelopeType(env) !== BACKUP_TYPE) {
    return { type: 'invalid', error: 'That file is not an Allfold backup. To import transactions from another app, use Import.' };
  }
  const savedAt = typeof env.savedAt === 'string' ? env.savedAt : '';
  if (env.format === BACKUP_FORMAT_ENCRYPTED) return { type: 'encrypted', savedAt };
  if (env.format === BACKUP_FORMAT) return { type: 'plain', savedAt };
  return { type: 'invalid', error: 'That backup was written by a different version of Allfold, which this build cannot read.' };
}

/** Read an encrypted backup. Async because the key derivation is.

    Every failure is named, for the same reason `readBackup` names its own: the
    screen has to say *why* a file will not restore, and "wrong passphrase" and
    "damaged file" are different things to tell the user. A wrong passphrase fails
    at `unlockVault`; a tampered ciphertext fails the GCM tag; both are refusals,
    never partial data. */
export async function readEncryptedBackup(
  text: string,
  passphrase: string,
): Promise<ReadBackupResult> {
  const type = inspectBackup(text);
  if (type.type === 'invalid') return { ok: false, error: type.error };
  if (type.type === 'plain') {
    return { ok: false, error: 'That backup is not encrypted, so it needs no passphrase.' };
  }
  const env = JSON.parse(text) as EncryptedBackupEnvelope;

  let dataKey: Uint8Array;
  try {
    dataKey = await unlockVault(env.vault, passphrase);
  } catch (err) {
    // A wrong passphrase and a damaged vault both land here; the vault's own
    // message already distinguishes them, so pass it through rather than
    // flattening the two into one vague line.
    return { ok: false, error: err instanceof Error ? err.message : 'That backup could not be opened.' };
  }

  let plain: string;
  try {
    // `type.savedAt` is the inspected string, so a non-string `savedAt` cannot
    // reach the AAD as `"undefined"` and quietly change what is authenticated.
    const bytes = await decrypt(dataKey, fromBase64(env.ciphertext), backupAad(type.savedAt));
    plain = new TextDecoder().decode(bytes);
  } catch {
    // The key was right but the bytes were altered — or the file is damaged.
    return { ok: false, error: 'That backup is damaged, or was altered after it was saved.' };
  }

  // The decrypted bytes are a plain envelope, so the same reader validates them.
  return readBackup(plain);
}

/** The filename a saved backup gets: `allfold-backup-2026-11-08.json`. The date
    is the local one, so two backups on different days never collide and a folder
    of them sorts chronologically by name. */
export function backupFilename(savedAt: Date = new Date()): string {
  const y = savedAt.getFullYear();
  const m = String(savedAt.getMonth() + 1).padStart(2, '0');
  const d = String(savedAt.getDate()).padStart(2, '0');
  return `allfold-backup-${y}-${m}-${d}.json`;
}
