/* Allfold — the native wiring for rates (iOS/Android).

   Metro loads this file in place of `ratesRuntime.ts` on a device. It keeps the
   rate in SQLite, opened lazily, so a rate fetched in a previous session is
   waiting on the next open.

   There is deliberately no background task. The app used to register an
   `expo-background-task` at start-up so a closed app could refresh its rates;
   that registration is what stopped the app opening on a phone — the process died
   during start-up, before any screen existed, so the failure could not be caught
   or shown. The open-time refresh and the foreground refresh both remain, and
   they are what the app relies on anyway (a background task is best-effort by
   design: the OS decides when, and iOS stops it entirely if the user force-quits). */

import * as SQLite from 'expo-sqlite';

import type { RatesCache } from './rates.ts';
import { ensureRatesSchema, sqliteRatesCache } from './ratesDb.ts';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** The rate database, opened once and reused. `openDatabaseAsync` is async, so
    the handle is a promise rather than a value; every caller awaits it. */
function ratesDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('allfold-rates.db').then(async (db) => {
      await ensureRatesSchema(db);
      return db;
    });
  }
  return dbPromise;
}

export function ratesCache(): RatesCache {
  return sqliteRatesCache(ratesDb);
}
