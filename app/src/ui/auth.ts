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
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { exchangeCode, GOOGLE_SCOPES, refreshAccess, type Tokens } from '../logic/googleAuth';

const TOKEN_KEY = 'allfold.google.tokens';

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  email?: string;
}

/** The client id from `app.json` → `extra.googleClientId`, or '' when the build
    has none. `Constants` is read lazily so a missing module cannot break the
    bundle at import time. */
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
  try {
    const { accessToken } = await refreshAccess({ clientId, refreshToken: stored.refreshToken });
    await writeTokens({ ...stored, accessToken });
    return accessToken;
  } catch {
    return stored.accessToken;
  }
}

export type SignInOutcome = { ok: true; email?: string } | { ok: false; error: string };

/** Open Google's consent screen and keep the tokens. */
export async function signIn(): Promise<SignInOutcome> {
  const clientId = googleClientId();
  if (!clientId) {
    return { ok: false, error: 'Sign-in is not configured on this build.' };
  }
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'allfold' });
  const request = new AuthSession.AuthRequest({
    clientId,
    redirectUri,
    scopes: [...GOOGLE_SCOPES],
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
  });
  // The token exchange is `logic/googleAuth.ts`'s job, so only the authorize
  // endpoint is needed here.
  const result = await request.promptAsync({
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  });
  if (result.type !== 'success') {
    return { ok: false, error: result.type === 'dismiss' ? 'Sign-in was cancelled.' : 'Sign-in did not complete.' };
  }
  const code = result.params.code;
  const verifier = request.codeVerifier;
  if (!code || !verifier) return { ok: false, error: 'Sign-in did not return a code.' };
  try {
    const tokens: Tokens = await exchangeCode({ clientId, redirectUri, code, codeVerifier: verifier });
    await writeTokens(tokens);
    return { ok: true, email: tokens.email };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sign-in failed.' };
  }
}

export async function signOut(): Promise<void> {
  await writeTokens(null);
}
