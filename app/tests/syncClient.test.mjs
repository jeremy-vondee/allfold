import test from 'node:test';
import assert from 'node:assert/strict';

import {
  appendBlob,
  readBlobs,
  readVault,
  syncConfigured,
  SYNC_URL,
  writeVault,
} from '../src/logic/syncClient.ts';

/** A fetch that answers from a table of canned responses and records the calls,
    so the client is tested without a network and without a mock library. */
function fakeFetch(answer) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    const a = answer(url, init);
    return {
      ok: a.status >= 200 && a.status < 300,
      status: a.status,
      json: async () => a.body,
    };
  };
  return { impl, calls };
}

const call = (impl) => ({ token: 'tok', baseUrl: 'https://sync.example', fetchImpl: impl });
const vault = { createdAt: '2026-01-01T00:00:00Z', kdf: 'argon2id', kdfParams: {}, wrappedKey: 'x' };

test('a build with no sync URL says so rather than pretending', () => {
  assert.equal(SYNC_URL, '');
  assert.equal(syncConfigured(), false);
});

test('a missing vault is an empty one, not an error', async () => {
  const { impl, calls } = fakeFetch(() => ({ status: 404, body: {} }));
  const out = await readVault(call(impl));
  assert.deepEqual(out, { ok: true, vault: null });
  assert.equal(calls[0].url, 'https://sync.example/vault');
  assert.equal(calls[0].headers.Authorization, 'Bearer tok');
});

test('a vault round-trips', async () => {
  const { impl } = fakeFetch(() => ({ status: 200, body: vault }));
  const out = await readVault(call(impl));
  assert.equal(out.ok, true);
  assert.equal(out.vault.createdAt, '2026-01-01T00:00:00Z');
});

test('an expired session is named, not a bare status', async () => {
  const { impl } = fakeFetch(() => ({ status: 401, body: {} }));
  const out = await readVault(call(impl));
  assert.equal(out.ok, false);
  assert.match(out.error, /session has expired/);
});

test('a vault that already exists is refused by name', async () => {
  const { impl } = fakeFetch(() => ({ status: 409, body: {} }));
  const out = await writeVault(call(impl), vault);
  assert.equal(out.ok, false);
  assert.match(out.error, /already has a vault/);
});

test('revisions are read from the cursor and default to none', async () => {
  const { impl, calls } = fakeFetch(() => ({
    status: 200,
    body: { revisions: [{ seq: 3, baseSeq: 2, ciphertext: 'c' }] },
  }));
  const out = await readBlobs(call(impl), 2);
  assert.equal(out.ok, true);
  assert.equal(out.revisions.length, 1);
  assert.equal(calls[0].url, 'https://sync.example/blobs?since=2');

  const empty = fakeFetch(() => ({ status: 200, body: {} }));
  const none = await readBlobs(call(empty.impl), -5);
  assert.deepEqual(none, { ok: true, revisions: [] });
  assert.equal(empty.calls[0].url, 'https://sync.example/blobs?since=0');
});

test('an append reports the sequence the server assigned', async () => {
  const { impl, calls } = fakeFetch(() => ({ status: 200, body: { seq: 7 } }));
  const out = await appendBlob(call(impl), { ciphertext: 'c', baseSeq: 6 });
  assert.deepEqual(out, { ok: true, seq: 7 });
  assert.equal(calls[0].method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].body), { ciphertext: 'c', baseSeq: 6 });
});

test('a stale baseSeq is a conflict carrying the server head', async () => {
  const { impl } = fakeFetch(() => ({ status: 409, body: { headSeq: 9 } }));
  const out = await appendBlob(call(impl), { ciphertext: 'c', baseSeq: 6 });
  assert.equal(out.ok, false);
  assert.equal(out.conflict, true);
  assert.equal(out.headSeq, 9);
});

test('an append with no usable seq is refused rather than stored', async () => {
  for (const body of [{}, { seq: 'x' }, { seq: 1.5 }, { seq: -1 }]) {
    const { impl } = fakeFetch(() => ({ status: 200, body }));
    const out = await appendBlob(call(impl), { ciphertext: 'c', baseSeq: 0 });
    assert.equal(out.ok, false, JSON.stringify(body));
  }
});

test('a network failure is a sentence, not an exception', async () => {
  const impl = async () => {
    throw new Error('offline');
  };
  const out = await readBlobs(call(impl), 0);
  assert.equal(out.ok, false);
  assert.match(out.error, /could not be reached/);
});

test('a trailing slash on the base is tolerated', async () => {
  const { impl, calls } = fakeFetch(() => ({ status: 404, body: {} }));
  await readVault({ ...call(impl), baseUrl: 'https://sync.example/' });
  assert.equal(calls[0].url, 'https://sync.example/vault');
});
