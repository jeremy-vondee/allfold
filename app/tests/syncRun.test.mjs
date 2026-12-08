import test from 'node:test';
import assert from 'node:assert/strict';

import { runSync } from '../src/logic/syncRun.ts';
import { INITIAL_SYNC_STATE } from '../src/logic/sync.ts';

const vault = {
  createdAt: '2026-01-01T00:00:00Z',
  kdf: 'argon2id',
  kdfParams: { memoryKiB: 1, iterations: 1, parallelism: 1, hashLength: 32, salt: 's' },
  wrappedKey: 'wk',
  check: 'c',
};

/** A server that keeps revisions in memory and a vault if one was written. */
function fakeServer({ startVault = null, revisions = [], head = 0 } = {}) {
  const s = { vault: startVault, revisions: [...revisions], head };
  return {
    s,
    ports: {
      readVault: async () => ({ ok: true, vault: s.vault }),
      writeVault: async (v) => {
        s.vault = v;
        return { ok: true };
      },
      readBlobs: async (since) => ({
        ok: true,
        revisions: s.revisions.filter((r) => r.seq > since),
      }),
      appendBlob: async (blob) => {
        if (blob.baseSeq !== s.head) {
          return { ok: false, conflict: true, headSeq: s.head, error: 'stale' };
        }
        s.head += 1;
        s.revisions.push({ ...blob, seq: s.head });
        return { ok: true, seq: s.head };
      },
      createVault: async () => ({ vault, dataKey: new Uint8Array([1]) }),
      unlockVault: async () => new Uint8Array([1]),
      sealBlob: async (_key, bytes, baseSeq) => ({ ciphertext: `sealed:${bytes.length}`, baseSeq }),
      openBlob: async (_key, blob) => new Uint8Array(blob.ciphertext.length),
    },
  };
}

const local = (over = {}) => ({
  state: { ...INITIAL_SYNC_STATE, enabled: true },
  plaintext: new Uint8Array([1, 2, 3]),
  dirty: true,
  ...over,
});

test('a device with no vault founds one and pushes its ledger', async () => {
  const { s, ports } = fakeServer();
  const out = await runSync(ports, local(), { passphrase: 'correct horse' });
  assert.equal(out.type, 'pushed');
  assert.equal(s.vault.createdAt, vault.createdAt);
  assert.equal(s.head, 1);
  assert.equal(out.state.lastSeq, 1);
  assert.equal(out.state.dirty, false);
});

test('a vault with no passphrase asks for one rather than guessing', async () => {
  const { ports } = fakeServer({ startVault: vault });
  const out = await runSync(ports, local(), {});
  assert.equal(out.type, 'needs-passphrase');
});

test('a wrong passphrase is named, not a crash', async () => {
  const { ports } = fakeServer({ startVault: vault });
  const bad = { ...ports, unlockVault: async () => { throw new Error('bad key'); } };
  const out = await runSync(bad, local(), { passphrase: 'nope' });
  assert.equal(out.type, 'error');
  assert.match(out.error, /does not open/);
});

test('a newer revision is pulled and reported, and nothing is pushed over it', async () => {
  const { s, ports } = fakeServer({
    startVault: vault,
    revisions: [{ seq: 1, baseSeq: 0, ciphertext: 'abcdef' }],
    head: 1,
  });
  const out = await runSync(ports, local({ dirty: true }), { passphrase: 'correct horse' });
  assert.equal(out.type, 'pulled');
  assert.equal(out.state.lastSeq, 1);
  assert.equal(s.head, 1, 'no push after a pull');
  assert.equal(out.superseded, false);
});

test('a pull that supersedes unsent work says so', async () => {
  const { ports } = fakeServer({
    startVault: vault,
    revisions: [{ seq: 2, baseSeq: 1, ciphertext: 'abcdef' }],
    head: 2,
  });
  const out = await runSync(
    ports,
    local({ dirty: true, state: { ...INITIAL_SYNC_STATE, enabled: true, lastSeq: 1 } }),
    { passphrase: 'correct horse' },
  );
  assert.equal(out.type, 'pulled');
  assert.equal(out.superseded, true);
});

test('a current device with nothing to push is up to date', async () => {
  const { ports } = fakeServer({ startVault: vault, head: 3 });
  const out = await runSync(
    ports,
    local({ dirty: false, state: { ...INITIAL_SYNC_STATE, enabled: true, lastSeq: 3 } }),
    { passphrase: 'correct horse' },
  );
  assert.equal(out.type, 'up-to-date');
});

test('a revision that will not open stops the run without applying anything', async () => {
  const { ports } = fakeServer({
    startVault: vault,
    revisions: [{ seq: 1, baseSeq: 0, ciphertext: 'x' }],
    head: 1,
  });
  const broken = { ...ports, openBlob: async () => { throw new Error('tag'); } };
  const out = await runSync(broken, local(), { passphrase: 'correct horse' });
  assert.equal(out.type, 'error');
  assert.equal(out.data, undefined);
  assert.equal(out.state.lastSeq, 0);
});

test('a conflict on push is reported and the device stays dirty', async () => {
  const { ports } = fakeServer({ startVault: vault, head: 5 });
  const out = await runSync(
    ports,
    local({ dirty: true, state: { ...INITIAL_SYNC_STATE, enabled: true, lastSeq: 0 } }),
    { passphrase: 'correct horse' },
  );
  // The fake has head 5 and no revisions, so the pull is empty and the push is
  // built on seq 0 — a conflict.
  assert.equal(out.type, 'error');
  assert.equal(out.state.dirty, true);
});

test('a server that cannot be read is an error, not a silent success', async () => {
  const { ports } = fakeServer();
  const down = { ...ports, readVault: async () => ({ ok: false, error: 'offline' }) };
  const out = await runSync(down, local(), { passphrase: 'correct horse' });
  assert.equal(out.type, 'error');
  assert.match(out.error, /offline/);
});
