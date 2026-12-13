/* Allfold — backup tests.

   A backup is the app's own dataset in a file. What matters is that it round-trips
   exactly — a restored ledger must be the ledger that was saved, to the penny —
   and that a file which is *not* a backup is refused with a reason rather than
   read as an empty ledger. Both are pinned here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKUP_FORMAT, BACKUP_FORMAT_ENCRYPTED, BACKUP_TYPE, backupCounts, backupFilename,
  buildBackup, buildEncryptedBackup, inspectBackup, MAX_BACKUP_CHARS, readBackup, readEncryptedBackup,
} from '../src/logic/backup.ts';
import { MIN_PASSPHRASE_LENGTH } from '../src/logic/vault.ts';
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
  assert.equal(env.type, BACKUP_TYPE);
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


/* ---------------- encrypted backups (format 2) ---------------- */

const PASS = 'correct horse battery staple';

/** Cheap KDF cost for tests: the real one is ~2s per derivation, and every case
    here would pay it. The read path still validates against KDF_LIMITS. */
const FAST = { memoryKiB: 256, iterations: 1, parallelism: 1, hashLength: 32 };

test('an encrypted backup round-trips to the same ledger', async () => {
  const original = demoData();
  const text = await buildEncryptedBackup(original, PASS, undefined, FAST);
  const r = await readEncryptedBackup(text, PASS);
  assert.equal(r.ok, true, r.ok ? '' : r.error);
  if (!r.ok) return;
  // The same guarantee a plain backup gives: the restored *stored* shape equals
  // the saved one. Compared as stored, not as the live object, because
  // `displayCurrency` is runtime context attached by `withContext` and is not
  // something a backup carries.
  assert.deepEqual(toStored(r.data), toStored(original));
});

test('the file holds no plaintext of the ledger', async () => {
  const original = demoData();
  // One date for both builds, so the two payloads are byte-identical: a whole-
  // payload check against a payload stamped a millisecond later can never match
  // and would pass over a file that sealed nothing.
  const at = new Date('2026-11-06T10:00:00.000Z');
  const text = await buildEncryptedBackup(original, PASS, at, FAST);
  const env = JSON.parse(text);

  // What the file says in clear is the envelope and nothing else: everything a
  // reader needs before a passphrase is asked for, and no field that could carry
  // the ledger's own.
  assert.deepEqual(Object.keys(env).sort(), ['app', 'ciphertext', 'format', 'savedAt', 'type', 'vault']);

  // The payload is bytes, so search the bytes. Searching the base64 text for a
  // short word tests the alphabet, not the encryption: "Euro" is four letters,
  // and 384k characters of base64 spell it roughly once in fifty files — this
  // assertion failed on its own randomness about 1.5% of runs. A quoted name is
  // six bytes and a byte match at that length cannot happen by chance.
  const bytes = Buffer.from(env.ciphertext, 'base64');
  const plain = Buffer.from(buildBackup(original, at), 'utf8');
  assert.equal(bytes.includes(plain), false, 'the file holds the whole plain payload');
  for (const { name } of original.wallets) {
    assert.equal(bytes.includes(Buffer.from(`"${name}"`, 'utf8')), false, `the file leaks the wallet name "${name}"`);
  }
  assert.equal(bytes.includes(Buffer.from('"balanceMinor"', 'utf8')), false, 'the file leaks the stored data shape');
});

test('the envelope says it is encrypted, and names its format', async () => {
  const text = await buildEncryptedBackup(demoData(), PASS, undefined, FAST);
  const k = inspectBackup(text);
  assert.equal(k.type, 'encrypted');
  const env = JSON.parse(text);
  assert.equal(env.format, BACKUP_FORMAT_ENCRYPTED);
  assert.equal(env.type, BACKUP_TYPE);
  assert.equal(env.app, 'Allfold');
  // The vault travels in clear so the key can be derived from the passphrase.
  assert.ok(env.vault && env.vault.kdfParams && env.vault.wrappedKey);
  // But the passphrase never does.
  assert.ok(!text.includes(PASS));
});

test('a wrong passphrase is refused, with a message that says so', async () => {
  const text = await buildEncryptedBackup(demoData(), PASS, undefined, FAST);
  const r = await readEncryptedBackup(text, 'not the passphrase');
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /passphrase is not correct/i);
});

test('a tampered ciphertext is refused rather than decrypted', async () => {
  const text = await buildEncryptedBackup(demoData(), PASS, undefined, FAST);
  const env = JSON.parse(text);
  // Flip one byte of the sealed payload. The GCM tag must catch it.
  const bytes = Buffer.from(env.ciphertext, 'base64');
  bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  env.ciphertext = bytes.toString('base64');
  const r = await readEncryptedBackup(JSON.stringify(env), PASS);
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /damaged|altered/i);
});

test('a rewritten savedAt is refused, because it is bound to the tag', async () => {
  const text = await buildEncryptedBackup(demoData(), PASS, new Date('2026-01-01T00:00:00Z'), FAST);
  const env = JSON.parse(text);
  env.savedAt = '2026-06-06T00:00:00.000Z';
  const r = await readEncryptedBackup(JSON.stringify(env), PASS);
  assert.equal(r.ok, false);
});

test('a plain backup is still readable, and is not mistaken for an encrypted one', async () => {
  const plain = buildBackup(demoData());
  assert.equal(inspectBackup(plain).type, 'plain');
  const r = readBackup(plain);
  assert.equal(r.ok, true);
  // And asking for the encrypted reader on a plain file says so plainly.
  const wrong = await readEncryptedBackup(plain, PASS);
  assert.equal(wrong.ok, false);
  assert.match(wrong.ok ? '' : wrong.error, /not encrypted/i);
});

test('a passphrase shorter than the floor is refused, not accepted silently', async () => {
  await assert.rejects(
    () => buildEncryptedBackup(demoData(), 'short'),
    /at least|characters/i,
  );
  // And the floor is the one the vault enforces, not a second number.
  assert.equal(MIN_PASSPHRASE_LENGTH, 8);
});

test('a file that is not a backup is named as such before any passphrase is asked for', () => {
  assert.equal(inspectBackup('not json').type, 'invalid');
  assert.equal(inspectBackup('{"type":"something-else"}').type, 'invalid');
  const future = JSON.parse(buildBackup(demoData()));
  future.format = 99;
  const k = inspectBackup(JSON.stringify(future));
  assert.equal(k.type, 'invalid');
  assert.match(k.type === 'invalid' ? k.error : '', /different version/);
});

test('an oversized file is refused before it is parsed', () => {
  // `JSON.parse` runs before any validation and holds the text twice, so a huge
  // file stalls or kills the tab before the app can say why. The cap is far above
  // any real ledger, so it only ever rejects something that was not a backup.
  const huge = 'x'.repeat(MAX_BACKUP_CHARS + 1);
  const plain = readBackup(huge);
  assert.equal(plain.ok, false);
  assert.match(plain.ok ? '' : plain.error, /too large/i);
  const type = inspectBackup(huge);
  assert.equal(type.type, 'invalid');
  assert.match(type.type === 'invalid' ? type.error : '', /too large/i);
  // A file at the cap still goes through the ordinary checks, not the cap.
  const atCap = readBackup('y'.repeat(MAX_BACKUP_CHARS));
  assert.equal(atCap.ok, false);
  assert.match(atCap.ok ? '' : atCap.error, /not readable as JSON/);
});
