/* Allfold — Google sign-in, the testable half.

   The pieces that fail quietly: a URL without `access_type=offline` returns no
   refresh token, so the backup works today and dies in an hour; a token
   response with no `access_token` returned as '' looks signed in and fails on
   the first upload. Both are pinned here against a fake fetch.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

import {
  authorizeUrl, base64url, emailFromIdToken, exchangeCode, fetchUserName, GOOGLE_SCOPES,
  notConfigured, parseRedirect, refreshAccess,
} from '../src/logic/googleAuth.ts';
import { oauthPage, oauthTarget } from '../workers/yahoo-quotes/src/oauth.mjs';

const url = authorizeUrl({
  clientId: 'cid.apps.googleusercontent.com',
  redirectUri: 'https://app.allfold.dev/',
  codeChallenge: 'abc123',
  state: 'st',
});

test('the authorize URL asks for offline access and consent', () => {
  const u = new URL(url);
  assert.equal(u.searchParams.get('access_type'), 'offline');
  // Without consent Google issues no refresh token on a repeat sign-in.
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('response_type'), 'code');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('code_challenge'), 'abc123');
  assert.equal(u.searchParams.get('state'), 'st');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://app.allfold.dev/');
});

test('the scope string is the Drive app folder and nothing wider', () => {
  assert.equal(new URL(url).searchParams.get('scope'), GOOGLE_SCOPES.join(' '));
  assert.ok(GOOGLE_SCOPES.includes('https://www.googleapis.com/auth/drive.appdata'));
  assert.ok(!GOOGLE_SCOPES.some((s) => s === 'https://www.googleapis.com/auth/drive'));
});

test('the code exchange posts an authorization_code grant and keeps both tokens', async () => {
  let seen;
  const tokens = await exchangeCode({
    clientId: 'cid',
    redirectUri: 'https://app.allfold.dev/',
    code: 'the-code',
    codeVerifier: 'verifier',
    fetchImpl: async (u, init) => {
      seen = { url: String(u), body: String(init.body) };
      return new Response(
        JSON.stringify({ access_token: 'at', refresh_token: 'rt', id_token: 'h.eyJlbWFpbCI6ImFAYi5jIn0.s' }),
        { status: 200 },
      );
    },
  });
  assert.match(seen.url, /oauth2\.googleapis\.com\/token/);
  const body = new URLSearchParams(seen.body);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code_verifier'), 'verifier');
  assert.equal(body.get('redirect_uri'), 'https://app.allfold.dev/');
  assert.equal(tokens.accessToken, 'at');
  assert.equal(tokens.refreshToken, 'rt');
  assert.equal(tokens.email, 'a@b.c');
});

test('a refused exchange names the status instead of returning nothing', async () => {
  await assert.rejects(
    () =>
      exchangeCode({
        clientId: 'cid',
        redirectUri: 'x',
        code: 'c',
        codeVerifier: 'v',
        fetchImpl: async () => new Response('{"error":"invalid_grant"}', { status: 400 }),
      }),
    /HTTP 400/,
  );
});

test('a token response with no access token is refused, not read as signed in', async () => {
  await assert.rejects(
    () =>
      exchangeCode({
        clientId: 'cid',
        redirectUri: 'x',
        code: 'c',
        codeVerifier: 'v',
        fetchImpl: async () => new Response(JSON.stringify({}), { status: 200 }),
      }),
    /no access token/,
  );
});

test('the refresh grant sends the refresh token and nothing else', async () => {
  let body;
  const out = await refreshAccess({
    clientId: 'cid',
    refreshToken: 'rt',
    fetchImpl: async (_u, init) => {
      body = new URLSearchParams(String(init.body));
      return new Response(JSON.stringify({ access_token: 'fresh' }), { status: 200 });
    },
  });
  assert.equal(body.get('grant_type'), 'refresh_token');
  assert.equal(body.get('refresh_token'), 'rt');
  assert.equal(out.accessToken, 'fresh');
});

test('an unreadable id_token yields no email rather than throwing', () => {
  assert.equal(emailFromIdToken(undefined), undefined);
  assert.equal(emailFromIdToken('not-a-jwt'), undefined);
  assert.equal(emailFromIdToken('a.!!!.c'), undefined);
});

test('an unconfigured build refuses in a sentence, without pretending', () => {
  const r = notConfigured();
  assert.equal(r.ok, false);
  assert.match(r.error, /not configured/);
});

/* ------------------------------------------------------- the redirect hop -- */

/* A web OAuth client may only redirect to https, and the phone needs its own
   scheme, so the worker sits between them. These pin both ends of that hop: the
   worker carries only the four OAuth parameters, and the app reads back only a
   URL that is its own. */

test('the redirect hop carries the OAuth parameters and nothing else', () => {
  assert.equal(oauthTarget('?code=abc&state=xyz'), 'allfold://oauth?code=abc&state=xyz');
  assert.equal(oauthTarget('?code=abc&redirect=https://evil.example'), 'allfold://oauth?code=abc');
  assert.equal(oauthTarget(''), 'allfold://oauth');
  assert.equal(
    oauthTarget('?error=access_denied&error_description=User+denied'),
    'allfold://oauth?error=access_denied&error_description=User+denied',
  );
});

test('a value cannot break out of the bounce page', () => {
  const nasty = oauthTarget('?code=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E');
  const html = oauthPage(nasty);
  assert.equal(html.includes('<script>alert(1)'), false);
  assert.equal(html.includes('"><script'), false);
});

test('the bounce page offers the app link as well as the jump', () => {
  const html = oauthPage(oauthTarget('?code=abc&state=xyz'));
  assert.match(html, /href="allfold:\/\/oauth\?code=abc&amp;state=xyz"/);
  assert.match(html, /location\.replace\("allfold:\/\/oauth\?code=abc&state=xyz"\)/);
});

test('the app reads back only its own redirect', () => {
  assert.deepEqual(parseRedirect('allfold://oauth?code=abc&state=xyz'), {
    code: 'abc', state: 'xyz', error: undefined,
  });
  assert.equal(parseRedirect('https://evil.example/?code=abc'), null);
  assert.equal(parseRedirect('allfold://something-else?code=abc'), null);
  assert.deepEqual(parseRedirect('allfold://oauth?error=access_denied'), {
    code: undefined, state: undefined, error: 'access_denied',
  });
});

test('base64url matches Node and carries no padding', () => {
  for (const n of [1, 2, 3, 16, 31, 32, 33, 64]) {
    const bytes = new Uint8Array(randomBytes(n));
    assert.equal(base64url(bytes), Buffer.from(bytes).toString('base64url'), `length ${n}`);
  }
  assert.equal(base64url(new Uint8Array([0xfb, 0xff])).includes('='), false);
});


/* ---------------- whose account this is ---------------- */

/* The More card greets the user by name, so the name has to come from Google and
   not from the address. A token minted before sign-in asked for `profile` has no
   name claim, which is why there are two asks: the userinfo endpoint (the usual
   one) and Drive's `about`, which the `drive.appdata` scope already allows. */
const answer = (bodies) => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = bodies.shift();
    return body === undefined
      ? { ok: false, status: 403, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => body };
  };
  return { calls, fetchImpl };
};

test('the account name comes from userinfo when the token can give one', async () => {
  const { calls, fetchImpl } = answer([{ name: 'Jeremy Vondee' }]);
  const name = await fetchUserName({ accessToken: 'tok', fetchImpl });
  assert.equal(name, 'Jeremy Vondee');
  assert.equal(calls.length, 1, 'one ask is enough when it answers');
  assert.match(calls[0], /oauth2\/v3\/userinfo/);
});

test('a token without the profile scope is named by Drive instead', async () => {
  const { calls, fetchImpl } = answer([{ sub: '123', email: 'jeremy@example.com' }, { user: { displayName: 'Jeremy Vondee' } }]);
  const name = await fetchUserName({ accessToken: 'tok', fetchImpl });
  assert.equal(name, 'Jeremy Vondee');
  assert.match(calls[1], /drive\/v3\/about\?fields=user/);
});

test('no name anywhere is no name, not an empty card', async () => {
  const { fetchImpl } = answer([{ sub: '123' }, undefined]);
  assert.equal(await fetchUserName({ accessToken: 'tok', fetchImpl }), undefined);
});

test('a network failure costs the name and nothing else', async () => {
  const fetchImpl = async () => {
    throw new Error('offline');
  };
  assert.equal(await fetchUserName({ accessToken: 'tok', fetchImpl }), undefined);
});
