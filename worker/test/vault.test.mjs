import test from 'node:test';
import assert from 'node:assert/strict';

import { handleSync, identity } from '../src/vault.js';

/** A KV namespace over a Map, with the two methods the handler uses. */
function fakeKV() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => void m.set(k, v),
    list: async ({ prefix }) => ({
      keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
    }),
    _map: m,
  };
}

const googleSays = (sub) => async () => ({ ok: true, json: async () => ({ sub }) });

const req = (method, path, body, token = 'tok') => {
  const url = new URL(`https://sync.example${path}`);
  const init = { method, headers: { Authorization: `Bearer ${token}` } };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return { request: new Request(url, init), url };
};

const vault = { createdAt: '2026-01-01T00:00:00Z', kdf: 'argon2id', kdfParams: {}, wrappedKey: 'wk' };

test('no token is unauthorized, not an anonymous vault', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  const { request, url } = req('GET', '/vault', undefined, '');
  const res = await handleSync(request, env, url, googleSays('u1'));
  assert.equal(res.status, 401);
});

test('a rejected token is unauthorized', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  const { request, url } = req('GET', '/vault');
  const res = await handleSync(request, env, url, async () => ({ ok: false, json: async () => ({}) }));
  assert.equal(res.status, 401);
});

test('a vault is stored and read back for its own account only', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  let r = req('PUT', '/vault', vault);
  assert.equal((await handleSync(r.request, env, r.url, googleSays('u1'))).status, 200);

  r = req('GET', '/vault');
  const got = await handleSync(r.request, env, r.url, googleSays('u1'));
  assert.equal(got.status, 200);
  assert.deepEqual(await got.json(), vault);

  // A different person is a different token, so a different cache entry.
  r = req('GET', '/vault', undefined, 'tok2');
  assert.equal((await handleSync(r.request, env, r.url, googleSays('u2'))).status, 404);
});

test('a second vault under the same account is refused', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  let r = req('PUT', '/vault', vault);
  await handleSync(r.request, env, r.url, googleSays('u1'));
  r = req('PUT', '/vault', { ...vault, createdAt: '2027-01-01T00:00:00Z' });
  assert.equal((await handleSync(r.request, env, r.url, googleSays('u1'))).status, 409);
  // The same record again is a harmless rewrite.
  r = req('PUT', '/vault', vault);
  assert.equal((await handleSync(r.request, env, r.url, googleSays('u1'))).status, 200);
});

test('blobs append against the head and pull from a cursor', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  const call = (method, path, body) => {
    const r = req(method, path, body);
    return handleSync(r.request, env, r.url, googleSays('u1'));
  };
  let res = await call('POST', '/blobs', { ciphertext: 'a', baseSeq: 0 });
  assert.deepEqual(await res.json(), { seq: 1 });
  res = await call('POST', '/blobs', { ciphertext: 'b', baseSeq: 1 });
  assert.deepEqual(await res.json(), { seq: 2 });

  const pulled = await (await call('GET', '/blobs?since=1')).json();
  assert.equal(pulled.revisions.length, 1);
  assert.equal(pulled.revisions[0].seq, 2);
  assert.equal(pulled.revisions[0].ciphertext, 'b');

  const all = await (await call('GET', '/blobs?since=0')).json();
  assert.deepEqual(all.revisions.map((r) => r.seq), [1, 2]);
});

test('a stale base is refused with the head, so the client can pull', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  const call = (body) => {
    const r = req('POST', '/blobs', body);
    return handleSync(r.request, env, r.url, googleSays('u1'));
  };
  await call({ ciphertext: 'a', baseSeq: 0 });
  const res = await call({ ciphertext: 'b', baseSeq: 0 });
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'stale base', headSeq: 1 });
});

test('a blob with no ciphertext or a bad base is refused', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  for (const body of [{}, { ciphertext: 'a' }, { ciphertext: 'a', baseSeq: -1 }, { ciphertext: 'a', baseSeq: 1.5 }]) {
    const r = req('POST', '/blobs', body);
    assert.equal((await handleSync(r.request, env, r.url, googleSays('u1'))).status, 400, JSON.stringify(body));
  }
});

test('the identity is cached so one sync is one Google round trip', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  let calls = 0;
  const google = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ sub: 'u1' }) };
  };
  const r1 = req('GET', '/vault');
  await identity(r1.request, env, google);
  const r2 = req('GET', '/vault');
  assert.equal(await identity(r2.request, env, google), 'u1');
  assert.equal(calls, 1);
});

test('a route that is not sync is left to the caller', async () => {
  const env = { ALLFOLD_KV: fakeKV() };
  const r = req('GET', '/latest');
  assert.equal(await handleSync(r.request, env, r.url, googleSays('u1')), null);
});

test('no KV binding fails loudly rather than accepting data', async () => {
  const r = req('GET', '/vault');
  const res = await handleSync(r.request, {}, r.url, googleSays('u1'));
  assert.equal(res.status, 503);
});
