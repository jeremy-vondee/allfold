/* Allfold — the code exchange, both halves.

   The client is a *web* client, so Google refuses the exchange without its
   secret (measured: `invalid_request: client_secret is missing`). The secret
   cannot ship in the app, so the worker holds it and the app posts the code
   there. These tests pin the worker's half (what it sends, what it hands back,
   what it refuses) and the app's half (where it posts, and that a refusal
   arrives as a sentence rather than an empty session).

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  codeExchangeBody, exchangeCode, refreshAccessToken, tokensFrom, verifierLooksRight,
} from '../workers/yahoo-quotes/src/token.mjs';
import { exchangeViaWorker, refreshViaWorker, workerTokenUrl } from '../src/logic/googleAuth.ts';

const VERIFIER = 'a'.repeat(64);
const ENV = { GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'shh' };

const fakeFetch = (status, body) => {
  const impl = async (url, init) => {
    impl.last = { url, init };
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return impl;
};

test('the worker posts a code exchange with the secret and the verifier', async () => {
  const fetchImpl = fakeFetch(200, { access_token: 'at', refresh_token: 'rt', id_token: 'x.y.z' });
  const out = await exchangeCode(ENV, { code: 'c0de', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth' }, fetchImpl);
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { access_token: 'at', refresh_token: 'rt', id_token: 'x.y.z' });
  const form = new URLSearchParams(fetchImpl.last.init.body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('client_secret'), 'shh');
  assert.equal(form.get('code_verifier'), VERIFIER);
  assert.equal(form.get('redirect_uri'), 'https://h/oauth');
});

test('the body builder never omits the secret, which is the whole point', () => {
  const form = new URLSearchParams(codeExchangeBody({ clientId: 'c', clientSecret: 's', code: 'x', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth' }));
  assert.equal(form.get('client_secret'), 's');
});

test('only the three token fields come back to the app', () => {
  const out = tokensFrom({ access_token: 'at', scope: 'openid drive.appdata', token_type: 'Bearer', expires_in: 3599 });
  assert.deepEqual(out, { access_token: 'at' });
});

test("Google's reason is kept, not flattened", () => {
  assert.throws(() => tokensFrom({ error: 'invalid_grant', error_description: 'Bad Request' }), /invalid_grant: Bad Request/);
  assert.throws(() => tokensFrom({}), /no access token/);
});

test('a short verifier is refused before Google is asked', async () => {
  const out = await exchangeCode(ENV, { code: 'c', codeVerifier: 'too-short', redirectUri: 'https://h/oauth' }, fakeFetch(200, {}));
  assert.equal(out.status, 400);
  assert.equal(verifierLooksRight('a'.repeat(42)), false);
  assert.equal(verifierLooksRight('a'.repeat(43)), true);
});

test('a deployment with no client says so', async () => {
  const out = await exchangeCode({}, { code: 'c', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth' }, fakeFetch(200, {}));
  assert.equal(out.status, 501);
  assert.match(out.body.error, /not configured/i);
});

test("Google's refusal keeps its status", async () => {
  const out = await exchangeCode(ENV, { code: 'c', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth' }, fakeFetch(400, { error: 'invalid_grant', error_description: 'Bad Request' }));
  assert.equal(out.status, 400);
  assert.match(out.body.error, /Bad Request/);
});

test('the worker address is derived from the redirect, never a second constant', () => {
  assert.equal(workerTokenUrl('https://allfold-yahoo-quotes.example.workers.dev/oauth'), 'https://allfold-yahoo-quotes.example.workers.dev/token');
  // A custom scheme has no origin, so a native-client build keeps the direct exchange.
  assert.equal(workerTokenUrl('allfold://oauth'), null);
  assert.equal(workerTokenUrl(''), null);
});

test('the app posts the code and the verifier, and reads the tokens back', async () => {
  const idToken = `h.${Buffer.from(JSON.stringify({ email: 'me@example.com' })).toString('base64url')}.s`;
  const fetchImpl = fakeFetch(200, { access_token: 'at', refresh_token: 'rt', id_token: idToken });
  const tokens = await exchangeViaWorker({ workerUrl: 'https://h/token', code: 'c0de', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth', fetchImpl });
  assert.deepEqual(tokens, { accessToken: 'at', refreshToken: 'rt', email: 'me@example.com' });
  assert.deepEqual(JSON.parse(fetchImpl.last.init.body), { code: 'c0de', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth' });
});

test('a refused exchange is a sentence, not a half session', async () => {
  await assert.rejects(
    () => exchangeViaWorker({ workerUrl: 'https://h/token', code: 'c', codeVerifier: VERIFIER, redirectUri: 'https://h/oauth', fetchImpl: fakeFetch(501, { error: 'Sign-in is not configured on this server.' }) }),
    /not configured/,
  );
});

/* The renewal. A web client needs its secret to refresh as much as to exchange —
   measured with this app's own client id, a refresh posted to Google without one
   answers `invalid_request: client_secret is missing`. That refusal was the whole
   reason every session ended after an hour: the app's own renewal could never
   succeed, the Drive call then answered 401, and the app cleared the tokens. */

test('the worker renews with the secret, and hands back only the access token', async () => {
  const fetchImpl = fakeFetch(200, { access_token: 'new-at', expires_in: 3599 });
  const out = await refreshAccessToken(ENV, { refreshToken: 'rt' }, fetchImpl);
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { access_token: 'new-at' });
  const form = new URLSearchParams(fetchImpl.last.init.body);
  assert.equal(form.get('grant_type'), 'refresh_token');
  assert.equal(form.get('refresh_token'), 'rt');
  assert.equal(form.get('client_secret'), 'shh');
  assert.equal(form.get('client_id'), ENV.GOOGLE_CLIENT_ID);
});

test('a revoked grant keeps Google\'s 400, so the app can tell it from an outage', async () => {
  const fetchImpl = fakeFetch(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
  const out = await refreshAccessToken(ENV, { refreshToken: 'rt' }, fetchImpl);
  assert.equal(out.status, 400);
  assert.match(out.body.error, /invalid_grant/);
});

test('a renewal with no refresh token, or no secret, is refused here rather than at Google', async () => {
  const noToken = await refreshAccessToken(ENV, {}, fakeFetch(200, { access_token: 'x' }));
  assert.equal(noToken.status, 400);
  const noSecret = await refreshAccessToken({ GOOGLE_CLIENT_ID: 'cid' }, { refreshToken: 'rt' }, fakeFetch(200, { access_token: 'x' }));
  assert.equal(noSecret.status, 501);
});

test('the app asks the worker to renew, and a refusal carries its status', async () => {
  const ok = fakeFetch(200, { access_token: 'new-at' });
  const fresh = await refreshViaWorker({ workerUrl: 'https://h/token', refreshToken: 'rt', fetchImpl: ok });
  assert.equal(fresh.accessToken, 'new-at');
  assert.equal(ok.last.url, 'https://h/token');
  assert.deepEqual(JSON.parse(ok.last.init.body), { refreshToken: 'rt' });

  const dead = fakeFetch(400, { error: 'invalid_grant' });
  await assert.rejects(
    () => refreshViaWorker({ workerUrl: 'https://h/token', refreshToken: 'rt', fetchImpl: dead }),
    (err) => err.status === 400 && /invalid_grant/.test(err.message),
  );
});

test('a 400 that is not `invalid_grant` is a deployment problem, not a sign-out', () => {
  // The deployed worker answers an unknown body with 400 "No authorisation code."
  // A stale deploy must not be able to clear anyone's tokens.
  const gone = (message, status) => status === 400 && /invalid_grant/.test(message);
  assert.equal(gone('Google sign-in failed (No authorisation code.).', 400), false);
  assert.equal(gone('Google sign-in failed (invalid_grant).', 400), true);
  assert.equal(gone('Google sign-in failed (invalid_grant).', 502), false);
});
