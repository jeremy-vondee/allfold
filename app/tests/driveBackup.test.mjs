/* Allfold — the Drive backup, against a fake fetch.

   The rule worth pinning: one file. A backup that makes a new file each time
   fills the user's Drive with copies and leaves them guessing which one is
   theirs, so the second upload must PATCH the first file's id rather than POST.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  downloadBackup, DRIVE_FILENAME, latestBackup, uploadBackup,
} from '../src/logic/driveBackup.ts';

const listEmpty = () => new Response(JSON.stringify({ files: [] }), { status: 200 });
const listOne = () =>
  new Response(JSON.stringify({ files: [{ id: 'f1', modifiedTime: '2026-11-01T10:00:00Z' }] }), {
    status: 200,
  });

test('latestBackup reads the app folder and returns the file', async () => {
  let seen;
  const out = await latestBackup({
    token: 't',
    fetchImpl: async (u) => {
      seen = String(u);
      return listOne();
    },
  });
  assert.match(seen, /spaces=appDataFolder/);
  const q = new URL(seen).searchParams.get('q');
  assert.match(q, new RegExp(`name = '${DRIVE_FILENAME}'`));
  assert.deepEqual(out, { id: 'f1', savedAt: '2026-11-01T10:00:00Z' });
});

test('an empty folder is null, not an error', async () => {
  assert.equal(await latestBackup({ token: 't', fetchImpl: async () => listEmpty() }), null);
});

test('the first backup creates a file in the app folder', async () => {
  let posted;
  const out = await uploadBackup({
    token: 't',
    bytes: new TextEncoder().encode('{"format":1}'),
    savedAt: '2026-11-29T09:00:00Z',
    fetchImpl: async (u, init) => {
      if (String(u).includes('spaces=appDataFolder')) return listEmpty();
      posted = { url: String(u), method: init.method, body: new TextDecoder().decode(init.body) };
      return new Response(JSON.stringify({ id: 'new1' }), { status: 200 });
    },
  });
  assert.equal(posted.method, 'POST');
  assert.match(posted.url, /upload\/drive\/v3\/files\?uploadType=multipart/);
  assert.match(posted.body, /appDataFolder/);
  assert.match(posted.body, /"format":1/);
  assert.equal(out.id, 'new1');
});

test('a second backup replaces the one file instead of adding another', async () => {
  let method;
  let url;
  await uploadBackup({
    token: 't',
    bytes: new TextEncoder().encode('x'),
    savedAt: '2026-11-29T10:00:00Z',
    fetchImpl: async (u, init) => {
      if (String(u).includes('spaces=appDataFolder')) return listOne();
      method = init.method;
      url = String(u);
      return new Response(JSON.stringify({ id: 'f1' }), { status: 200 });
    },
  });
  assert.equal(method, 'PATCH');
  assert.match(url, /upload\/drive\/v3\/files\/f1\?uploadType=multipart/);
});

test('an expired token says to sign in again', async () => {
  await assert.rejects(
    () => latestBackup({ token: 't', fetchImpl: async () => new Response('', { status: 401 }) }),
    /Sign in again/,
  );
});

test('a download returns the bytes the backup will be read from', async () => {
  const bytes = await downloadBackup({
    token: 't',
    id: 'f1',
    fetchImpl: async (u) => {
      assert.match(String(u), /files\/f1\?alt=media/);
      return new Response(new Uint8Array([1, 2, 3]));
    },
  });
  assert.deepEqual([...bytes], [1, 2, 3]);
});
