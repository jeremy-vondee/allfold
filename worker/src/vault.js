/* Allfold — the sync server, as a Worker on the free tier.

   Zero-knowledge by construction: this file never sees a passphrase, a data key
   or a plaintext ledger. It stores a `VaultRecord` (KDF parameters plus a wrapped
   key) and a list of `EncryptedBlob`s, and can open neither.

   Routes, and nothing else (the same four `docs/SYNC.md` specifies):

     GET  /vault            → the VaultRecord, or 404
     PUT  /vault            → store a VaultRecord; 409 if one already exists
     GET  /blobs?since=N    → every revision with seq > N, oldest first
     POST /blobs            → append one; 409 + headSeq if baseSeq is stale

   Identity is the Google account: the app sends its access token, and the
   Worker asks Google who it belongs to. That keeps the app's side of the bargain
   — no password of its own, no account database — and means a user's vault is
   keyed by their `sub`, which never changes even if their email does.

   The userinfo answer is cached in KV for five minutes: it is one round trip
   per sync operation otherwise, and the answer cannot change inside a token's
   lifetime.

   Bindings: `ALLFOLD_KV` (KV namespace). `wrangler.toml` names it; a deployment
   without it fails every sync route loudly rather than silently accepting data. */

const USERINFO = 'https://www.googleapis.com/oauth2/v3/userinfo';
const USERINFO_TTL_SECONDS = 300;
const MAX_BLOB_BYTES = 2_000_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

/** The caller's Google `sub`, or null when the token is missing or rejected. */
export async function identity(request, env, fetchImpl = fetch) {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;

  const cacheKey = `who:${token}`;
  const cached = await env.ALLFOLD_KV.get(cacheKey);
  if (cached) return cached;

  let res;
  try {
    res = await fetchImpl(USERINFO, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  const sub = body && typeof body.sub === 'string' ? body.sub : '';
  if (!sub) return null;
  // The token itself is the cache key and is not written to the log; the value
  // is only the account it belongs to.
  await env.ALLFOLD_KV.put(cacheKey, sub, { expirationTtl: USERINFO_TTL_SECONDS });
  return sub;
}

const vaultKey = (sub) => `vault:${sub}`;
const headKey = (sub) => `head:${sub}`;
const blobKey = (sub, seq) => `blob:${sub}:${String(seq).padStart(12, '0')}`;

const isSeq = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Handles a sync route, or returns null so the caller can answer 404.

    `fetchImpl` is injected so the handler is testable against a fake Google.
    `onIdentified` is optional: it is called with the caller's `sub` as soon as
    it is known, so the caller can attribute analytics (and any error thrown
    later in this handler) to that user.
    `track` is optional too: `track(event, properties)` reports an analytics
    event for the identified caller. Properties never carry ciphertext. */
export async function handleSync(request, env, url, fetchImpl = fetch, onIdentified, track) {
  const emit = (event, properties) => {
    if (typeof track !== 'function') return;
    try {
      track(event, properties);
    } catch {
      // Analytics must never change the sync answer.
    }
  };
  if (!url.pathname.startsWith('/vault') && !url.pathname.startsWith('/blobs')) return null;
  if (!env || !env.ALLFOLD_KV) return json({ error: 'sync is not configured' }, 503);

  const sub = await identity(request, env, fetchImpl);
  if (!sub) return json({ error: 'unauthorized' }, 401);
  if (typeof onIdentified === 'function') onIdentified(sub);

  if (url.pathname === '/vault' && request.method === 'GET') {
    const stored = await env.ALLFOLD_KV.get(vaultKey(sub));
    if (!stored) return json({ error: 'no vault' }, 404);
    return new Response(stored, {
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  if (url.pathname === '/vault' && request.method === 'PUT') {
    const body = await request.text();
    if (body.length > 64_000) return json({ error: 'vault too large' }, 413);
    let record;
    try {
      record = JSON.parse(body);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    if (!record || typeof record.createdAt !== 'string' || typeof record.wrappedKey !== 'string') {
      return json({ error: 'not a vault record' }, 400);
    }
    const existing = await env.ALLFOLD_KV.get(vaultKey(sub));
    if (existing) {
      const held = JSON.parse(existing);
      // A second device must not replace a vault the user already has data
      // sealed under: the wrapped key would no longer match the blobs.
      if (held.createdAt !== record.createdAt) return json({ error: 'vault exists' }, 409);
    }
    await env.ALLFOLD_KV.put(vaultKey(sub), JSON.stringify(record));
    if (!existing) emit('vault_created', { vault_bytes: body.length });
    return json({ ok: true });
  }

  if (url.pathname === '/blobs' && request.method === 'GET') {
    const sinceRaw = Number(url.searchParams.get('since') ?? 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;
    const list = await env.ALLFOLD_KV.list({ prefix: `blob:${sub}:` });
    const revisions = [];
    for (const key of list.keys) {
      const seq = Number(key.name.slice(`blob:${sub}:`.length));
      if (!isSeq(seq) || seq <= since) continue;
      const stored = await env.ALLFOLD_KV.get(key.name);
      if (!stored) continue;
      try {
        revisions.push({ ...JSON.parse(stored), seq });
      } catch {
        // A row that will not parse is skipped rather than failing the pull:
        // one corrupt revision must not stop a device applying the rest.
      }
    }
    revisions.sort((a, b) => a.seq - b.seq);
    emit('sync_revisions_pulled', { since_seq: since, revision_count: revisions.length });
    return json({ revisions });
  }

  if (url.pathname === '/blobs' && request.method === 'POST') {
    const body = await request.text();
    if (body.length > MAX_BLOB_BYTES) return json({ error: 'blob too large' }, 413);
    let blob;
    try {
      blob = JSON.parse(body);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    if (!blob || typeof blob.ciphertext !== 'string' || !isSeq(blob.baseSeq)) {
      return json({ error: 'not an encrypted blob' }, 400);
    }
    const headRaw = await env.ALLFOLD_KV.get(headKey(sub));
    const head = headRaw ? Number(headRaw) : 0;
    // Last-write-wins under Option A: the append must be built on the head the
    // server holds, or the client has to pull first.
    if (blob.baseSeq !== head) {
      emit('sync_push_conflicted', { base_seq: blob.baseSeq, head_seq: head });
      return json({ error: 'stale base', headSeq: head }, 409);
    }
    const seq = head + 1;
    await env.ALLFOLD_KV.put(blobKey(sub, seq), JSON.stringify({ ciphertext: blob.ciphertext, baseSeq: blob.baseSeq }));
    await env.ALLFOLD_KV.put(headKey(sub), String(seq));
    emit('sync_revision_pushed', { seq, blob_bytes: body.length });
    return json({ seq });
  }

  return json({ error: 'method not allowed' }, 405);
}
