/* The SQLite key/value store, tested against a fake database.

   `storageDb.ts` is pure: the handle is passed in, so this exercises the real
   logic — the SQL it issues, the upsert, the defensive read — without a device
   and without `expo-sqlite`. Same approach as `ratesDb.test.mjs`. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ensureStoreSchema, KV_TABLE, sqliteStore } from '../src/logic/storageDb.ts';

/** A tiny stand-in for `SQLiteDatabase`'s synchronous methods: one table, an
    INSERT … ON CONFLICT, and SELECT by key. Enough to exercise the store's SQL
    shape without pretending to be SQLite. */
function fakeDb() {
  const rows = new Map();
  const calls = [];
  return {
    rows,
    calls,
    execSync(sql) {
      calls.push(['exec', sql]);
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${KV_TABLE}`));
    },
    runSync(sql, ...params) {
      calls.push(['run', sql, params]);
      if (/^DELETE FROM/.test(sql.trim())) {
        assert.match(sql, new RegExp(`DELETE FROM ${KV_TABLE} WHERE key = \\?`));
        rows.delete(params[0]);
        return {};
      }
      assert.match(sql, /INSERT INTO kv/);
      assert.match(sql, /ON CONFLICT\(key\) DO UPDATE/);
      rows.set(params[0], params[1]);
      return {};
    },
    getFirstSync(sql, ...params) {
      calls.push(['get', sql, params]);
      assert.match(sql, /SELECT value FROM kv WHERE key = \?/);
      return rows.has(params[0]) ? { value: rows.get(params[0]) } : null;
    },
  };
}

test('a value written is the value read back', () => {
  const store = sqliteStore(() => fakeDb());
  store.set('allfold.data.v1', '{"version":1}');
  assert.equal(store.get('allfold.data.v1'), '{"version":1}');
});

test('an absent key is null, not undefined or a throw', () => {
  const store = sqliteStore(() => fakeDb());
  assert.equal(store.get('never-written'), null);
});

test('writing a key twice updates it rather than failing on the primary key', () => {
  const store = sqliteStore(() => fakeDb());
  store.set('k', 'first');
  store.set('k', 'second');
  assert.equal(store.get('k'), 'second');
});

test('the table is created once, not on every read', () => {
  const db = fakeDb();
  const store = sqliteStore(() => db);
  store.get('a');
  store.get('b');
  store.set('c', '1');
  const schemaCalls = db.calls.filter(([type, sql]) => type === 'exec' && /CREATE TABLE/.test(sql));
  assert.equal(schemaCalls.length, 1);
});

test('the database is opened once, lazily, on first use', () => {
  let opens = 0;
  const db = fakeDb();
  const store = sqliteStore(() => {
    opens++;
    return db;
  });
  assert.equal(opens, 0, 'nothing is opened just by constructing the store');
  store.get('a');
  store.set('b', '2');
  store.get('c');
  assert.equal(opens, 1);
});

test('a read that fails is treated as "no value", so a broken database cannot stop the app opening', () => {
  const store = sqliteStore(() => ({
    execSync() {},
    runSync() {},
    getFirstSync() {
      throw new Error('database is locked');
    },
  }));
  assert.equal(store.get('anything'), null);
});

test('a write that fails throws, which is how the caller learns the data did not save', () => {
  const store = sqliteStore(() => ({
    execSync() {},
    runSync() {
      throw new Error('disk full');
    },
    getFirstSync() {
      return null;
    },
  }));
  // `writeJson` catches this and returns false; the store itself must not swallow
  // it, or a full disk would look like a successful save.
  assert.throws(() => store.set('k', 'v'), /disk full/);
});

test('ensureStoreSchema creates the table the store reads', () => {
  const db = fakeDb();
  ensureStoreSchema(db);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0][0], 'exec');
});

test('remove deletes the row, and reading it afterwards gives null', () => {
  // The device backend is what a wipe actually clears, and it is the one path
  // no browser test can reach — so the DELETE is pinned here.
  const db = fakeDb();
  const store = sqliteStore(() => db);
  store.set('allfold.data.v1', 'sealed-blob');
  assert.equal(store.get('allfold.data.v1'), 'sealed-blob');

  store.remove('allfold.data.v1');

  assert.equal(store.get('allfold.data.v1'), null, 'the row is gone, not blanked');
  assert.equal(db.rows.has('allfold.data.v1'), false);
  const del = db.calls.filter(([type, sql]) => type === 'run' && /^DELETE FROM/.test(sql.trim()));
  assert.equal(del.length, 1, 'one DELETE issued');
});
