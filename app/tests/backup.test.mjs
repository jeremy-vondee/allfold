/* Allfold — backup tests.

   A backup is the app's own dataset in a file. What matters is that it round-trips
   exactly — a restored ledger must be the ledger that was saved, to the penny —
   and that a file which is *not* a backup is refused with a reason rather than
   read as an empty ledger. Both are pinned here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKUP_FORMAT, BACKUP_KIND, backupCounts, backupFilename, buildBackup, readBackup,
} from '../src/logic/backup.ts';
import { seedData, toStored } from '../src/logic/store.ts';
import { demoData } from '../src/data/demo.ts';

/* ---------------- round trip ---------------- */

test('a dataset round-trips through a backup exactly', () => {
  const data = demoData();
  const text = buildBackup(data, new Date('2026-11-08T12:00:00Z'));
  const back = readBackup(text);
  assert.equal(back.ok, true);
  // The payload is the stored shape, so a restored dataset equals the one the
  // app would load from its own store — not merely "close".
  assert.deepEqual(back.ok ? toStored(back.data) : null, toStored(data));
});

test('a backup names the app and the format, and carries the saved date', () => {
  const text = buildBackup(demoData(), new Date('2026-11-08T12:00:00Z'));
  const env = JSON.parse(text);
  assert.equal(env.app, 'Allfold');
  assert.equal(env.kind, BACKUP_KIND);
  assert.equal(env.format, BACKUP_FORMAT);
  assert.equal(env.savedAt, '2026-11-08T12:00:00.000Z');
  assert.ok(env.data, 'the envelope carries the dataset');
});

test('an empty ledger backs up and restores as an empty ledger', () => {
  const empty = { ...seedData(), wallets: [], accounts: [], holdings: [], transactions: [], transfers: [], trades: [], budgets: [], planned: [] };
  const back = readBackup(buildBackup(empty));
  assert.equal(back.ok, true);
  assert.equal(back.ok ? back.data.wallets.length : -1, 0);
});

/* ---------------- refusals ---------------- */

test('a file that is not JSON is refused', () => {
  const r = readBackup('Date,Amount\n2026-03-04,-1\n');
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /not readable as JSON/);
});

test('a JSON file that is not an Allfold backup is refused, and points at Import', () => {
  const r = readBackup(JSON.stringify({ transactions: [{ date: '2026-03-04' }] }));
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /not an Allfold backup/);
  // A foreign JSON export belongs on the import screen, so the refusal says so.
  assert.match(r.ok ? '' : r.error, /Import/);
});

test('a backup from a different format version is refused, not misread', () => {
  const text = buildBackup(demoData());
  const env = JSON.parse(text);
  env.format = 99;
  const r = readBackup(JSON.stringify(env));
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /different version/);
});

test('a damaged payload is refused rather than read as an empty ledger', () => {
  const text = buildBackup(demoData());
  const env = JSON.parse(text);
  env.data = { version: 1 }; // no wallets list at all
  const r = readBackup(JSON.stringify(env));
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /damaged/);
});

/* ---------------- summary and filename ---------------- */

test('the counts describe what is in the dataset', () => {
  const data = demoData();
  const c = backupCounts(data);
  assert.equal(c.wallets, data.wallets.length);
  assert.equal(c.transactions, data.transactions.length);
  assert.equal(c.accounts, data.accounts.length);
});

test('the filename is dated, so a folder of backups sorts by name', () => {
  assert.equal(backupFilename(new Date('2026-11-08T12:00:00')), 'allfold-backup-2026-11-08.json');
  assert.equal(backupFilename(new Date('2026-01-02T12:00:00')), 'allfold-backup-2026-01-02.json');
});
