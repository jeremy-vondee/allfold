/* Allfold — SQLite rate cache tests.

   The native rate cache is the same `RatesCache` contract as the web one, with
   SQLite underneath. The risk is not the SQL — it is that a stored row is read
   back as the right shape, and that a bad row costs one fetch rather than taking
   the app down. So the tests drive a fake database that records the SQL it was
   given and holds one row, rather than a device.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ensureRatesSchema, RATES_TABLE, RATES_TASK, runRatesRefresh, sqliteRatesCache,
} from '../src/logic/ratesDb.ts';
import { RATES_SYNC_TAG } from '../src/logic/rates.ts';

/** A fake `SQLiteDatabase`: enough to hold the single rates row. */
function fakeDb() {
  let row = null;
  const execs = [];
  return {
    execs,
    row: () => row,
    async execAsync(sql) { execs.push(sql); },
    async runAsync(sql, ...params) { row = { payload: params[0] }; },
    async getFirstAsync() { return row; },
  };
}

const FEED = {
  timestamp: 1794506400,
  base: 'USD',
  rates: { USD: 1, GBP: 0.756072, NGN: 1346.9 },
};

test('the schema is created idempotently, pinned to a single row', async () => {
  const db = fakeDb();
  await ensureRatesSchema(db);
  assert.match(db.execs[0], /CREATE TABLE IF NOT EXISTS/);
  assert.match(db.execs[0], new RegExp(RATES_TABLE));
  assert.match(db.execs[0], /CHECK \(id = 1\)/, 'one current rate set, so one row');
});

test('a saved rate is read back with its direction intact', async () => {
  const db = fakeDb();
  const cache = sqliteRatesCache(async () => db);
  await cache.save({ gbpPerUnit: { GBP: 1, USD: 0.756072 }, fetchedAt: 5, source: 'api.exchangerate.fun' });
  const held = await cache.load();
  assert.equal(held.source, 'api.exchangerate.fun');
  assert.ok(Math.abs(held.gbpPerUnit.USD - 0.756072) < 1e-12);
});

test('an empty cache reads as no rate, not an error', async () => {
  const cache = sqliteRatesCache(async () => fakeDb());
  assert.equal(await cache.load(), null);
});

test('a corrupt row costs a fetch, not the app', async () => {
  // A half-written or hand-edited row must not throw out of load().
  const db = fakeDb();
  db.runAsync('', 'not json at all');
  const cache = sqliteRatesCache(async () => db);
  assert.equal(await cache.load(), null);
});

test('the native task name matches the web sync tag', () => {
  // Same idea on both platforms; a rename on one side would leave the other
  // registering a refresh that never runs.
  assert.equal(RATES_TASK, RATES_SYNC_TAG);
});

test('the background refresh fetches and stores the feed', async () => {
  const db = fakeDb();
  const cache = sqliteRatesCache(async () => db);
  const ok = await runRatesRefresh(cache, async () => ({ ok: true, json: async () => FEED }));
  assert.equal(ok, true);
  const held = await cache.load();
  assert.ok(Math.abs(held.gbpPerUnit.USD - 0.756072) < 1e-12);
});

test('a failed background refresh reports failure and keeps the old rate', async () => {
  const db = fakeDb();
  const cache = sqliteRatesCache(async () => db);
  await cache.save({ gbpPerUnit: { GBP: 1, USD: 0.7 }, fetchedAt: 1, source: 'api.exchangerate.fun' });
  const ok = await runRatesRefresh(cache, async () => { throw new Error('offline'); });
  assert.equal(ok, false, 'the task result tells the OS it failed');
  const held = await cache.load();
  assert.equal(held.gbpPerUnit.USD, 0.7, 'the last known rate survives a failed refresh');
});
