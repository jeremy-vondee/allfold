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

   Encryption is not here yet. This writes plain JSON, and the file is exactly as
   private as the device it is saved to. */

import {
  fromStored, parseStored, toStored,
  type LoadedData, type StoredData,
} from './store.ts';

/** The envelope's marker, so a random JSON file is not mistaken for a backup. */
export const BACKUP_KIND = 'allfold-backup';

/** The current backup format. A future encrypted format is a new number. */
export const BACKUP_FORMAT = 1;

export interface BackupEnvelope {
  app: 'Allfold';
  kind: typeof BACKUP_KIND;
  format: number;
  /** When the file was written, ISO-8601. Informational — the data carries its
      own dates, and nothing reads this to decide anything. */
  savedAt: string;
  data: StoredData;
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
    kind: BACKUP_KIND,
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
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not readable as JSON.' };
  }
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'That file is not an Allfold backup.' };
  }
  const env = raw as Partial<BackupEnvelope>;
  if (env.kind !== BACKUP_KIND) {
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

/** The filename a saved backup gets: `allfold-backup-2026-11-08.json`. The date
    is the local one, so two backups on different days never collide and a folder
    of them sorts chronologically by name. */
export function backupFilename(savedAt: Date = new Date()): string {
  const y = savedAt.getFullYear();
  const m = String(savedAt.getMonth() + 1).padStart(2, '0');
  const d = String(savedAt.getDate()).padStart(2, '0');
  return `allfold-backup-${y}-${m}-${d}.json`;
}
