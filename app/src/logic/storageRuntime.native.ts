/* Allfold — the device key/value backend (iOS/Android).

   Metro loads this in place of `storageRuntime.ts` on a device. The app's data is
   a JSON blob, the preferences are short strings, and both live in one SQLite
   table instead of `localStorage`, which a device does not have.

   **The seam stays synchronous, and that is the whole design.** `loadData` runs
   inside a `useMemo` during render, so the app needs its ledger on the first
   paint; an async store would mean a loading state and a blank first frame.
   `openDatabaseSync` / `getFirstSync` / `runSync` are expo-sqlite's synchronous
   API, so the device can answer during render exactly as `localStorage` does.
   The web copy of this seam could not do the same (its SQLite runs in a worker
   over `SharedArrayBuffer`), which is why web keeps `localStorage` — the two
   platforms differ only in where the bytes are, never in the interface.

   The database is opened once and reused. Opening it at import would run before
   the app is ready; opening it per call would reopen the file on every read. */

import * as SQLite from 'expo-sqlite';

import { memoryStore, type KeyValueStore } from './storage.ts';
import { sqliteStore } from './storageDb.ts';

let db: SQLite.SQLiteDatabase | null = null;
let broken = false;

function handle(): SQLite.SQLiteDatabase {
  if (!db) db = SQLite.openDatabaseSync('allfold.db');
  return db;
}

/** The device backend: the app's `KeyValueStore`, backed by SQLite.

    If the database cannot be opened — no native module in this build, a file the
    OS refuses, a full disk — the session runs on an in-memory store rather than
    throwing out of the first render. The ledger then works for as long as the app
    is open and does not survive a relaunch, which is a bad day and not a crash;
    the alternative is an app that will not open at all and says nothing. The
    failure is reported once so Settings › DIAGNOSTICS can explain it. */
export function defaultStore(): KeyValueStore {
  if (broken) return memoryStore();
  try {
    handle();
    return sqliteStore(handle);
  } catch (error) {
    broken = true;
    console.warn('Allfold: SQLite unavailable, running in memory', error);
    return memoryStore();
  }
}
