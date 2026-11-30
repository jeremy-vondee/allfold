/* Allfold — the SQLite side of the rate cache.

   Split out from `rates.ts` so it has no platform imports at all: this file is
   pure TypeScript that a node test can load. The
   database handle is passed in rather than opened here, exactly as
   `persistentRatesCache` takes a `CacheStorage` — so the cache logic is tested
   against a fake database, not a device.

   Why SQLite at all: on the web the rate cache lives in Cache Storage, which the
   page and the service worker share. A native app has no Cache Storage and no
   service worker, so it needs a different backend behind the same `RatesCache`
   seam — and `expo-sqlite` is already the stack's database (AGENTS.md), so the
   rate blob sits next to the data it will eventually live with. */

import type { RatesCache } from './rates.ts';
import { ratesFromStored } from './rates.ts';

/** The one table. A single row, id pinned to 1 by a CHECK, because there is only
    ever one current rate set. */
export const RATES_TABLE = 'rates_cache';

/** The slice of `expo-sqlite`'s `SQLiteDatabase` this needs. Narrow on purpose:
    a fake in a test is a few lines, and the real handle satisfies it. */
export interface SqlDatabase {
  execAsync(sql: string): Promise<unknown>;
  runAsync(sql: string, ...params: unknown[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null>;
}

/** Create the table if it is not there. Safe to call on every open. */
export async function ensureRatesSchema(db: SqlDatabase): Promise<void> {
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS ${RATES_TABLE} (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       payload TEXT NOT NULL
     );`,
  );
}

/** A `RatesCache` backed by SQLite.

    The row holds JSON that is either a normalised `Rates` or a raw feed body;
    `ratesFromStored` reads both, so the shape written by one caller cannot break
    another. A row that will not parse is treated as no cached rate, which costs
    one fetch rather than taking the app down — the same rule as the web cache.

    `getDb` is a function, not a handle, so the database can be opened lazily on
    first use rather than at import. */
export function sqliteRatesCache(getDb: () => Promise<SqlDatabase>): RatesCache {
  return {
    async load() {
      try {
        const row = await (await getDb()).getFirstAsync<{ payload: string }>(
          `SELECT payload FROM ${RATES_TABLE} WHERE id = 1`,
        );
        if (!row) return null;
        return ratesFromStored(JSON.parse(row.payload));
      } catch {
        return null;
      }
    },
    async save(rates) {
      try {
        await (await getDb()).runAsync(
          `INSERT INTO ${RATES_TABLE} (id, payload) VALUES (1, ?)
             ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`,
          JSON.stringify(rates),
        );
      } catch {
        // A database that refuses the write must not break the fetch that
        // produced the rate; the old row, if any, is still readable.
      }
    },
  };
}
