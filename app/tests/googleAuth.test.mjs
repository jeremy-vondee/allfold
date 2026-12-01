/* Allfold — Google sign-in, the testable half.

   The pieces that fail quietly: a URL without `access_type=offline` returns no
   refresh token, so the backup works today and dies in an hour; a token
   response with no `access_token` returned as '' looks signed in and fails on
   the first upload. Both are pinned here against a fake fetch.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  authorizeUrl, emailFromIdToken, exchangeCode, GOOGLE_SCOPES, notConfigured, refreshAccess,
} from '../src/logic/googleAuth.ts';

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
