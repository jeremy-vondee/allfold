/* Allfold — Google sign-in, the part that can be tested.

   The OAuth dance has two halves. This is the half that is arithmetic: the
   authorize URL (with PKCE and the scopes Allfold asks for) and the two token
   calls. They are pure and take an injected `fetchImpl`, the same seam
   `logic/quotes.ts` uses, so the suite never touches the network.

   The platform half — opening a browser, catching the redirect, storing the
   token in the keystore — lives in `ui/auth.ts`. Splitting it this way is what
   lets the parts that go wrong quietly (a missing scope, a token response with
   no token, a 401) be pinned by a test.

   What Allfold asks Google for, and why nothing more:
   - `openid` + `email` + `profile`: who is signed in, so Settings can say so
     and the user can tell two accounts apart. `profile` is what carries the
     account's own name, which is what the app shows; it is non-sensitive.
   - `drive.appdata`: one hidden app folder. It is a *non-sensitive* scope, so
     there is no Google verification review, and it can hold a backup file and
     nothing else — the app cannot see the rest of the user's Drive. */

import type { Result } from './mutate.ts';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.appdata',
] as const;

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

export interface AuthorizeInput {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}

/** The URL the browser opens. `access_type=offline` is what asks for a refresh
    token, and `prompt=consent` is what makes Google actually issue one: without
    it a second sign-in on the same account returns no refresh token, and the
    backup stops working the first time the access token expires. */
export function authorizeUrl(input: AuthorizeInput): string {
  const url = new URL(AUTH_ENDPOINT);
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', input.state);
  return url.toString();
}

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  /** From the id_token, for the Settings row. Not verified here: it arrived
      over TLS from Google's own token endpoint, which is the trust boundary. */
  email?: string;
  /** The account's display name, from the same token. Absent on a token issued
      before the `profile` scope was asked for. */
  name?: string;
}

async function postForm(
  body: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<Record<string, unknown>> {
  const res = await fetchImpl(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    // The status is the diagnostic: 400 is a bad code or a used one, 401 a
    // revoked client. A sentence on screen cannot carry it, so it goes in the
    // message and lands in the diagnostics log.
    throw new Error(`Google sign-in failed (HTTP ${res.status}).`);
  }
  return (await res.json()) as Record<string, unknown>;
}

/** Where the redirect host bounces Google's answer into the app.

    A *web* OAuth client may only redirect to https (Google refuses a custom
    scheme there), and the phone needs a custom scheme to come back to the app.
    So the answer lands on the worker, which hands it to this scheme. Both ends
    are pinned here, and `tests/googleAuth.test.mjs` asserts the rule. */
export const APP_REDIRECT = 'allfold://oauth';

/** The path the redirect host answers on, e.g. `https://<worker>/oauth`. */
export const OAUTH_PATH = '/oauth';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** base64url without padding — the encoding PKCE uses for the verifier and the
    challenge, and the one Google echoes back in `state`. */
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] as number;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += ALPHABET[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += ALPHABET[b2 & 63];
  }
  return out;
}

/** What came back from the redirect, or null when the URL is not ours. */
export function parseRedirect(url: string): { code?: string; state?: string; error?: string } | null {
  if (!url.startsWith(APP_REDIRECT)) return null;
  const at = url.indexOf('?');
  const params = new URLSearchParams(at === -1 ? '' : url.slice(at + 1));
  const code = params.get('code') ?? undefined;
  const state = params.get('state') ?? undefined;
  const error = params.get('error') ?? undefined;
  return { code, state, error };
}

/** Read the email out of an id_token. No signature check: see `Tokens.email`. */
export function emailFromIdToken(idToken: string | undefined): string | undefined {
  return claimFromIdToken(idToken, 'email');
}

/** The account's own name, from the same token. */
export function nameFromIdToken(idToken: string | undefined): string | undefined {
  return claimFromIdToken(idToken, 'name');
}

function claimFromIdToken(idToken: string | undefined, claim: 'email' | 'name'): string | undefined {
  if (!idToken) return undefined;
  const payload = idToken.split('.')[1];
  if (!payload) return undefined;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as Record<string, unknown>;
    const value = claims[claim];
    return typeof value === 'string' && value.trim() ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function exchangeCode(input: {
  clientId: string;
  redirectUri: string;
  code: string;
  codeVerifier: string;
  fetchImpl?: typeof fetch;
}): Promise<Tokens> {
  const body = await postForm(
    {
      client_id: input.clientId,
      code: input.code,
      code_verifier: input.codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: input.redirectUri,
    },
    input.fetchImpl ?? fetch,
  );
  const accessToken = body.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    // Returning '' here would look signed in and fail on the first upload.
    throw new Error('Google returned no access token.');
  }
  const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : undefined;
  const idToken = typeof body.id_token === 'string' ? body.id_token : undefined;
  const name = nameFromIdToken(idToken);
  return {
    accessToken,
    refreshToken,
    email: emailFromIdToken(idToken),
    ...(name ? { name } : {}),
  };
}

const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const DRIVE_ABOUT_ENDPOINT = 'https://www.googleapis.com/drive/v3/about';

/** The account's name, asked for with the access token.

    The id token's `name` claim only exists once sign-in has been granted the
    `profile` scope, so a token minted before that asks for it here — the app's
    own record of who is signed in must not be an address. A token without
    `profile` answers with no name at all, which is not an error: the caller keeps
    what it has. */
export async function fetchUserName(input: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<string | undefined> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const ask = async (url: string, pick: (body: Record<string, unknown>) => unknown) => {
    try {
      const res = await fetchImpl(url, { headers: { authorization: `Bearer ${input.accessToken}` } });
      if (!res.ok) return undefined;
      const value = pick((await res.json()) as Record<string, unknown>);
      return typeof value === 'string' && value.trim() ? value : undefined;
    } catch {
      return undefined;
    }
  };
  const named = (body: Record<string, unknown>) => body.name;
  const owner = (body: Record<string, unknown>) =>
    (body.user as { displayName?: unknown } | undefined)?.displayName;
  /* The id token's own claim is the usual path, and this is the same endpoint
     the token came from. The second ask is Drive's: `drive.appdata` is a scope
     every signed-in install already holds, and `about.get` names the account
     even when the token predates `profile` — which is exactly the case that
     left the card with an address to work from. */
  return (
    (await ask(USERINFO_ENDPOINT, named)) ??
    (await ask(`${DRIVE_ABOUT_ENDPOINT}?fields=user`, owner))
  );
}

/** A fresh access token from the stored refresh token. The access token lives an
    hour; the refresh token is what makes "back up now" work next month. */
export async function refreshAccess(input: {
  clientId: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string }> {
  const body = await postForm(
    {
      client_id: input.clientId,
      refresh_token: input.refreshToken,
      grant_type: 'refresh_token',
    },
    input.fetchImpl ?? fetch,
  );
  const accessToken = body.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error('Google returned no access token.');
  }
  return { accessToken };
}

/** Where the code exchange happens, when the OAuth client is a *web* client.

    Google refuses a token exchange from a web client without its secret —
    measured, not assumed: a bogus code against this client id answers
    `invalid_request: client_secret is missing`. A secret cannot ship in a
    bundle, so the worker holds it and this is the address it listens on.
    Derived from the redirect URI so the two can never point at different hosts:
    `https://host/oauth` → `https://host/token`. A custom scheme has no origin,
    so a build using one keeps the direct exchange. */
export function workerTokenUrl(redirectUri: string): string | null {
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== 'https:') return null;
    return `${url.origin}/token`;
  } catch {
    return null;
  }
}

/** The renewal, through the worker — the only door that can work.

    A web OAuth client needs its secret to renew, exactly as it needs it to
    exchange, so a refresh sent straight to Google answers
    `invalid_request: client_secret is missing` and every session died at the
    hour mark. `refreshAccess` above stays for a build with no worker (a custom
    scheme, no origin to derive one from); everything else uses this.

    A refused renewal throws Google's own reason, and the *status* decides what
    the caller may do: 400 `invalid_grant` means the grant is gone and the user
    must sign in again, while a 502 means Google could not be reached and the
    saved tokens must be kept. */
export async function refreshViaWorker(input: {
  workerUrl: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const res = await fetchImpl(input.workerUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: input.refreshToken }),
  });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // Falls through to the status sentence.
  }
  if (!res.ok) {
    const why = typeof body.error === 'string' ? body.error : `HTTP ${res.status}`;
    const err = new Error(`Google sign-in failed (${why}).`);
    // Kept on the error so `freshAccessToken` can tell a dead grant from an
    // unreachable server without parsing a sentence.
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  const accessToken = body.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error('Google returned no access token.');
  }
  return { accessToken };
}

/** The exchange, through the worker. Same contract as `exchangeCode`: tokens
    back or a thrown reason, so the caller does not care which door was used. */
export async function exchangeViaWorker(input: {
  workerUrl: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<Tokens> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const res = await fetchImpl(input.workerUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      code: input.code,
      codeVerifier: input.codeVerifier,
      redirectUri: input.redirectUri,
    }),
  });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // Falls through to the status sentence: a body that is not JSON is a
    // deployment problem, not something a user can act on.
  }
  if (!res.ok) {
    const why = typeof body.error === 'string' ? body.error : `HTTP ${res.status}`;
    throw new Error(`Google sign-in failed (${why}).`);
  }
  const accessToken = body.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error('Google returned no access token.');
  }
  const idToken = typeof body.id_token === 'string' ? body.id_token : undefined;
  const name = nameFromIdToken(idToken);
  return {
    accessToken,
    refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : undefined,
    email: emailFromIdToken(idToken),
    ...(name ? { name } : {}),
  };
}

/** The honest answer when the build has no OAuth client configured. Sign-in is
    inert rather than broken: nothing opens, and the row says why. */
export function notConfigured(): Result {
  return { ok: false, error: 'Sign-in is not configured on this build.' };
}
