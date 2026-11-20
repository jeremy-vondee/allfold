/* Allfold — the SQLite side of the key/value store.

   Split out from `storage.ts` so it has no platform imports: this file is pure
   TypeScript a node test can load. The database handle is passed in rather than
   opened here, exactly as `ratesDb.ts` takes one, so the store is tested against
   a fake database rather than a device.

   Why this exists: on the web the app's data lives in `localStorage`, which a
   device does not have. A native app keeps it in SQLite instead, behind the same
   `KeyValueStore` seam, so `store.ts` and every screen are unchanged. The seam is
   deliberately **synchronous** — `loadData` runs during render, so the store must
   answer on the first paint — and `expo-sqlite`'s `openDatabaseSync` /
   `getFirstSync` are what make that possible.

   There is no migration step, and that is not an omission. No device build has
   ever held data: the app has only ever run as a PWA, where the store is
   `localStorage` and stays that way. Moving a web user's ledger onto a device is
   a backup-and-restore job (`backup.ts`), not a storage migration — so inventing
   a `migrated` marker here would guard against a case that cannot occur. */

import type { KeyValueStore } from './storage.ts';

/** The one table: a key, and its value as text. The values are the same strings
    `localStorage` would hold — a JSON blob for the dataset, `'1'`/`'0'` for a
    switch — so `readJson`, `readBool` and the rest work on either backend. */
export const KV_TABLE = 'kv';

/** The slice of `expo-sqlite`'s `SQLiteDatabase` this needs. Narrow on purpose:
    the *synchronous* methods only, because the seam is synchronous, and a fake in
    a test is then a few lines. */
export interface SqlSyncDatabase {
  execSync(sql: string): void;
  runSync(sql: string, ...params: unknown[]): unknown;
  getFirstSync<T>(sql: string, ...params: unknown[]): T | null;
}

/** Create the table if it is not there. Safe to call on every open. */
export function ensureStoreSchema(db: SqlSyncDatabase): void {
  db.execSync(
    `CREATE TABLE IF NOT EXISTS ${KV_TABLE} (
       key TEXT PRIMARY KEY NOT NULL,
       value TEXT NOT NULL
     );`,
  );
}

/** A `KeyValueStore` backed by SQLite.

    `getDb` is a function, not a handle, so the database opens lazily on first use
    and is opened once — opening it at import would run before the app is ready,
    and opening it per call would reopen the file on every read.

    Reads are defensive for the same reason the web store's are: a database that
    will not answer is treated as "no value yet" rather than thrown, because a
    broken read must not stop the app from opening. A write is allowed to throw —
    `writeJson` catches it and reports the failure, which is how a caller learns
    the data did not save. */
export function sqliteStore(getDb: () => SqlSyncDatabase): KeyValueStore {
  let db: SqlSyncDatabase | null = null;
  const handle = (): SqlSyncDatabase => {
    if (!db) {
      db = getDb();
      ensureStoreSchema(db);
    }
    return db;
  };
  return {
    get(key) {
      try {
        const row = handle().getFirstSync<{ value: string }>(
          `SELECT value FROM ${KV_TABLE} WHERE key = ?`,
          key,
        );
        return row ? row.value : null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      handle().runSync(
        `INSERT INTO ${KV_TABLE} (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        key,
        value,
      );
    },
    remove(key) {
      handle().runSync(`DELETE FROM ${KV_TABLE} WHERE key = ?`, key);
    },
  };
}
