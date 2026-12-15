/* Allfold — the platform half of Google sign-in.

   `logic/googleAuth.ts` builds the URL and exchanges the code; this opens the
   browser, catches the redirect, and keeps the token. Kept thin on purpose: the
   parts that decide anything are pure and tested, and this file is the glue that
   cannot be.

   The token is a secret, so where it lives differs by platform:
   - a device: `expo-secure-store`, which is the Keychain / Keystore;
   - the web: `localStorage`, because a browser has no keystore and pretending
     otherwise would be worse than saying so. This is the same honesty as the
     ledger itself, which is plain on the web and sealed behind a passphrase when
     the user sets one.

   Sign-in is inert when the build carries no OAuth client id. That is the
   honest state for a build with no Google project attached: the row says so and
   nothing opens, rather than a blank browser tab and no explanation. */

import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Linking, Platform } from 'react-native';

import {
  authorizeUrl, base64url, exchangeCode, exchangeViaWorker, fetchUserName, GOOGLE_SCOPES,
  parseRedirect, refreshAccess, refreshViaWorker, workerTokenUrl, type Tokens,
} from '../logic/googleAuth';

const TOKEN_KEY = 'allfold.google.tokens';

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  email?: string;
  name?: string;
}

/** The client id from `app.json` → `extra.googleClientId`, or '' when the build
    has none. `Constants` is read lazily so a missing module cannot break the
    bundle at import time. */
/** The https redirect the Google client is registered with, from
    `app.json` → `extra.googleRedirectUri`. Empty on a build that has none. */
export function googleRedirectUri(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants') as {
      default?: { expoConfig?: { extra?: { googleRedirectUri?: string } } };
    };
    const extra = Constants.default?.expoConfig?.extra;
    return typeof extra?.googleRedirectUri === 'string' ? extra.googleRedirectUri : '';
  } catch {
    return '';
  }
}

/** How long the app waits for the browser to come back before it gives up. */
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;

/** PKCE: a fresh verifier per attempt, its SHA-256 as the challenge, and a
    `state` to match the answer to this attempt. */
async function pkce(): Promise<{ verifier: string; challenge: string; state: string }> {
  const verifier = base64url(Crypto.getRandomBytes(32));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const challenge = digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { verifier, challenge, state: base64url(Crypto.getRandomBytes(16)) };
}

export function googleClientId(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants') as {
      default?: { expoConfig?: { extra?: { googleClientId?: string } } };
    };
    const extra = Constants.default?.expoConfig?.extra;
    return typeof extra?.googleClientId === 'string' ? extra.googleClientId : '';
  } catch {
    return '';
  }
}

async function readRaw(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

async function writeRaw(value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (value === null) globalThis.localStorage?.removeItem(TOKEN_KEY);
      else globalThis.localStorage?.setItem(TOKEN_KEY, value);
    } catch {
      // A browser that refuses storage still lets the session work; it just will
      // not survive a reload.
    }
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(TOKEN_KEY);
  else await SecureStore.setItemAsync(TOKEN_KEY, value);
}

export async function readTokens(): Promise<StoredTokens | null> {
  const raw = await readRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (typeof parsed.accessToken !== 'string' || !parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
    };
  } catch {
    return null;
  }
}

export async function writeTokens(tokens: StoredTokens | null): Promise<void> {
  await writeRaw(tokens ? JSON.stringify(tokens) : null);
}

/** A usable access token, refreshed when the stored one has expired. Returns
    null when there is nothing stored or the refresh was refused — the caller
    says "sign in again", it does not guess. */
export async function freshAccessToken(): Promise<string | null> {
  const stored = await readTokens();
  if (!stored) return null;
  if (!stored.refreshToken) return stored.accessToken;
  const clientId = googleClientId();
  if (!clientId) return stored.accessToken;
  // The renewal goes through the worker whenever the build has one: this client
  // is a web client, so Google refuses a refresh that carries no secret, and
  // that refusal is what made every session expire after an hour.
  const worker = workerTokenUrl(googleRedirectUri());
  try {
    const { accessToken } = worker
      ? await refreshViaWorker({ workerUrl: worker, refreshToken: stored.refreshToken })
      : await refreshAccess({ clientId, refreshToken: stored.refreshToken });
    await writeTokens({ ...stored, accessToken });
    return accessToken;
  } catch (err) {
    // Only a refused grant signs anyone out. A server that could not be reached
    // (or a refresh that is not configured) leaves the saved tokens alone and
    // falls back to the token in hand, so coming back online is enough.
    // `invalid_grant` is Google's own word for a grant that is gone — revoked,
    // expired past recovery, or the OAuth app deleted. Only that signs anyone
    // out: a 400 for any other reason (a worker that does not know the refresh
    // grant yet) is a deployment problem, and dropping the tokens over it would
    // turn a stale deploy into a forced sign-out.
    const failure = err as { status?: number; message?: string };
    const gone = failure.status === 400 && /invalid_grant/.test(failure.message ?? '');
    if (gone) {
      await writeTokens(null);
      return null;
    }
    return stored.accessToken;
  }
}

export type SignInOutcome =
  | { ok: true; email?: string; name?: string }
  | { ok: false; error: string };

/** Open Google's consent screen and keep the tokens. */
export async function signIn(): Promise<SignInOutcome> {
  const clientId = googleClientId();
  if (!clientId) {
    return { ok: false, error: 'Sign-in is not configured on this build.' };
  }
  const redirectUri = googleRedirectUri() || AuthSession.makeRedirectUri({ scheme: 'allfold' });
  const fresh = await pkce();
  const { challenge, state } = fresh;
  let verifier = fresh.verifier;
  const url = authorizeUrl({ clientId, redirectUri, codeChallenge: challenge, state });

  let code: string;
  if (Platform.OS === 'web') {
    // A browser can complete the round trip in place; there is no app to return
    // to, so the popup flow stays.
    const request = new AuthSession.AuthRequest({
      clientId,
      redirectUri,
      scopes: [...GOOGLE_SCOPES],
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
    });
    const result = await request.promptAsync({
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    });
    if (result.type !== 'success') {
      return { ok: false, error: result.type === 'dismiss' ? 'Sign-in was cancelled.' : 'Sign-in did not complete.' };
    }
    if (!result.params.code || !request.codeVerifier) {
      return { ok: false, error: 'Sign-in did not return a code.' };
    }
    code = result.params.code;
    verifier = request.codeVerifier;
  } else {
    // The phone: the system browser runs the consent screen, the worker bounces
    // Google's answer to `allfold://oauth`, and Android hands that to the app.
    // `Linking` is core React Native, so this path needs no native module and
    // ships by OTA.
    const answer = await new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (value: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        subscription.remove();
        resolve(value);
      };
      const subscription = Linking.addEventListener('url', (event) => {
        if (parseRedirect(event.url)) finish(event.url);
      });
      const timer = setTimeout(() => finish(null), SIGN_IN_TIMEOUT_MS);
      void Linking.openURL(url).catch(() => finish(null));
    });
    if (!answer) return { ok: false, error: 'Sign-in did not complete.' };
    const got = parseRedirect(answer);
    // A `state` that does not match is an answer to a different attempt, so it
    // is dropped rather than exchanged — the CSRF guard OAuth defines.
    if (!got || got.state !== state) return { ok: false, error: 'Sign-in did not complete.' };
    if (got.error) return { ok: false, error: 'Sign-in was cancelled.' };
    if (!got.code) return { ok: false, error: 'Sign-in did not return a code.' };
    code = got.code;
  }

  try {
    // A web OAuth client needs its secret at the token endpoint, and a secret
    // cannot ship in a bundle — so the exchange goes through the worker that
    // also answers the redirect. A build with no https redirect (a native
    // client) exchanges directly, where no secret is needed.
    const workerUrl = workerTokenUrl(redirectUri);
    const tokens: Tokens = workerUrl
      ? await exchangeViaWorker({ workerUrl, code, codeVerifier: verifier, redirectUri })
      : await exchangeCode({ clientId, redirectUri, code, codeVerifier: verifier });
    await writeTokens(tokens);
    return { ok: true, email: tokens.email, name: tokens.name };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sign-in failed.' };
  }
}

/** The account's real name, asked of Google and remembered.

    A token minted before sign-in asked for `profile` carries no name claim, so
    the card had only the address to work from. This asks Google with the access
    token in hand; a token without the scope answers with no name, which costs one
    request and changes nothing. */
export async function refreshProfileName(): Promise<string | undefined> {
  const stored = await readTokens();
  if (!stored || stored.name) return stored?.name;
  const accessToken = await freshAccessToken();
  if (!accessToken) return undefined;
  const name = await fetchUserName({ accessToken });
  if (!name) return undefined;
  const now = await readTokens();
  if (now) await writeTokens({ ...now, name });
  return name;
}

export async function signOut(): Promise<void> {
  await writeTokens(null);
}
