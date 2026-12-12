/* Allfold — the code exchange, on the worker.

   Why this exists at all: the OAuth client is a **web** client, and Google
   refuses a token exchange from one without `client_secret` — measured, not
   assumed: posting a bogus code to Google's token endpoint with this client id
   answers `invalid_request: client_secret is missing`. A secret cannot ship in
   an app bundle, so the exchange happens here, where the secret is a Worker
   secret and never leaves.

   What that costs, and why it is small: the worker now sees a one-use
   authorisation code. It cannot use it — the code is bound to the PKCE verifier,
   which never leaves the phone, and the code is spent by the first exchange.

   The route is public, so it decides nothing it can be talked out of: the client
   id and secret are the worker's own, and only the three token fields are handed
   back. `id_token` is read by the app for the email and the Drive call; nothing
   here interprets it. */

export const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

/** Only these three come back to the app. `scope`, `token_type` and `expires_in`
    are Google's bookkeeping; forwarding them invites the app to trust a second
    source of truth about what was granted. */
const KEEP = ['access_token', 'refresh_token', 'id_token'];

/** RFC 7636: a verifier is 43–128 characters from an unreserved alphabet. A
    shorter one is a client bug, and Google would answer with a vague 400. */
export function verifierLooksRight(verifier) {
  return typeof verifier === 'string' && /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

/** The form body Google's token endpoint expects for an authorization code. */
export function codeExchangeBody(input) {
  return new URLSearchParams({
    client_id: input.clientId,
    client_secret: input.clientSecret,
    code: input.code,
    code_verifier: input.codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: input.redirectUri,
  }).toString();
}

/** Google's answer, reduced. Throws with Google's own description on an error
    body, because "sign-in failed" with no reason is unfixable. */
export function tokensFrom(body) {
  if (body && typeof body.error === 'string') {
    const detail = typeof body.error_description === 'string' ? `: ${body.error_description}` : '';
    throw new Error(`${body.error}${detail}`);
  }
  if (!body || typeof body.access_token !== 'string' || !body.access_token) {
    throw new Error('Google returned no access token.');
  }
  const out = { access_token: body.access_token };
  for (const key of KEEP.slice(1)) {
    if (typeof body[key] === 'string' && body[key]) out[key] = body[key];
  }
  return out;
}

/** The other half of the same secret: renewing an access token.

    Google refuses a refresh from a web client without `client_secret` exactly
    as it refuses the code exchange — measured with this app's own client id:
    `invalid_request: client_secret is missing`. That made every session a
    one-hour session, because the app's own refresh could never succeed, the
    Drive call then answered 401 and the app cleared the tokens. So the refresh
    comes here too.

    A revoked or expired grant answers 400 `invalid_grant`, and that status is
    kept: the app has to tell "this grant is gone, sign in again" from "the
    network was down", and only the first should sign anyone out. */
export async function refreshAccessToken(env, input, fetchImpl = fetch) {
  const clientId = env?.GOOGLE_CLIENT_ID;
  const clientSecret = env?.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return { status: 501, body: { error: 'Sign-in is not configured on this server.' } };
  }
  const refreshToken = input?.refreshToken;
  if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 4096) {
    return { status: 400, body: { error: 'No refresh token.' } };
  }

  let res;
  try {
    res = await fetchImpl(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }).toString(),
    });
  } catch (err) {
    return { status: 502, body: { error: 'Google could not be reached.', detail: String(err?.message ?? err) } };
  }

  let body;
  try {
    body = await res.json();
  } catch {
    return { status: 502, body: { error: 'Google sent something that is not JSON.' } };
  }
  try {
    const tokens = tokensFrom(body);
    return { status: 200, body: tokens };
  } catch (err) {
    return { status: res.ok ? 502 : res.status, body: { error: String(err?.message ?? err) } };
  }
}

/** What the route answers: `{ status, body }`, so the caller sets the response
    headers and nothing here has to know about CORS. */
export async function exchangeCode(env, input, fetchImpl = fetch) {
  const clientId = env?.GOOGLE_CLIENT_ID;
  const clientSecret = env?.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    // 501, not 500: nothing is broken, the deployment has not been given a
    // client yet. The app shows this sentence.
    return { status: 501, body: { error: 'Sign-in is not configured on this server.' } };
  }
  if (typeof input?.code !== 'string' || !input.code || input.code.length > 4096) {
    return { status: 400, body: { error: 'No authorisation code.' } };
  }
  if (!verifierLooksRight(input.codeVerifier)) {
    return { status: 400, body: { error: 'No PKCE verifier.' } };
  }
  if (typeof input.redirectUri !== 'string' || !input.redirectUri) {
    return { status: 400, body: { error: 'No redirect URI.' } };
  }

  let res;
  try {
    res = await fetchImpl(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: codeExchangeBody({
        clientId,
        clientSecret,
        code: input.code,
        codeVerifier: input.codeVerifier,
        redirectUri: input.redirectUri,
      }),
    });
  } catch (err) {
    return { status: 502, body: { error: 'Google could not be reached.', detail: String(err?.message ?? err) } };
  }

  let body;
  try {
    body = await res.json();
  } catch {
    return { status: 502, body: { error: 'Google sent something that is not JSON.' } };
  }
  try {
    const tokens = tokensFrom(body);
    return { status: 200, body: tokens };
  } catch (err) {
    // A refused exchange keeps Google's status (usually 400) and its reason.
    return { status: res.ok ? 502 : res.status, body: { error: String(err?.message ?? err) } };
  }
}
