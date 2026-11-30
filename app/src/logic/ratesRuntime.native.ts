/* Allfold — the native wiring for rates (iOS/Android).

   Metro loads this file in place of `ratesRuntime.ts` on a device. It does two
   things the web cannot do the same way:

   - It keeps the rate in SQLite, opened lazily and shared with the background
     task, so a rate the task fetched while the app was closed survives a relaunch
     (an in-memory cache would not).
   - It registers an `expo-background-task`, which the OS runs on its own schedule
     via WorkManager (Android) / BGTaskScheduler (iOS). Best-effort by design: the
     OS decides when, and iOS stops it entirely if the user force-quits the app.

   The task is defined in the global scope, as `expo-task-manager` requires — not
   inside a component, where it would be re-registered on every render and might
   never run when the app is cold-started by the OS. */

import * as BackgroundTask from 'expo-background-task';
import * as SQLite from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';

import type { RatesCache } from './rates.ts';
import { ensureRatesSchema, RATES_TASK, runRatesRefresh, sqliteRatesCache } from './ratesDb.ts';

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

// Defined at import, in the global scope, as TaskManager requires. A cold start
// by the OS imports this module before the task runs, so the definition is in
// place by the time the task is invoked. Guarded because this runs while the
// module is being evaluated: a throw here would stop the app before any screen
// exists, and a device that cannot register the task still refreshes its rates
// while it is open.
try {
  if (!TaskManager.isTaskDefined(RATES_TASK)) {
    TaskManager.defineTask(RATES_TASK, async () => {
      const ok = await runRatesRefresh(sqliteRatesCache(ratesDb));
      return ok
        ? BackgroundTask.BackgroundTaskResult.Success
        : BackgroundTask.BackgroundTaskResult.Failed;
    });
  }
} catch {
  // No background task. The open-time refresh covers it.
}

/** Ask the OS to run the refresh in the background, once, on app start.

    Registration is idempotent and cheap, and doing it on every start is how the
    task stays registered after a reinstall or an OS that cleared it. Failure is
    swallowed: on a simulator, or an OS build without the capability, the app must
    still open — it simply refreshes on open instead, which it does regardless. */
export function installRatesBackgroundTask(): void {
  const status = BackgroundTask.getStatusAsync();
  status
    .then((s) => {
      if (s === BackgroundTask.BackgroundTaskStatus.Restricted) return undefined;
      return TaskManager.isTaskRegisteredAsync(RATES_TASK).then((registered) =>
        registered
          ? undefined
          : BackgroundTask.registerTaskAsync(RATES_TASK, { minimumInterval: 60 }),
      );
    })
    .catch(() => undefined);
}
