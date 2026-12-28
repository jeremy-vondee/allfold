/* Allfold — getting a new build of the app, on a device.

   The app ships as an APK with `expo-updates`, so a JavaScript change can reach
   an installed copy without a new install. The default policy checks on launch
   and applies what it found on the *next* launch — correct, and invisible, which
   is why it reads as "updates do not work" when someone is watching for one.
   This seam makes it something the user can do: check now, and restart into it.

   Loaded lazily, like every other native module here: a build without
   expo-updates must still open. */

import { logDiagnostic, technicalDetail } from '../logic/diagnostics';
import { readJson, readNumber, type KeyValueStore } from '../logic/storage';

export type UpdateResult = 'none' | 'downloaded' | 'unsupported';

/** What is running, as data rather than a sentence, so a screen can lay it out
    and translate it. `null` when this build cannot take updates at all. */
export interface RunningUpdate {
  id: string | null;
  created: Date | null;
  embedded: boolean;
}

type UpdatesModule = typeof import('expo-updates');

let loaded: Promise<UpdatesModule | null> | null = null;

function load(): Promise<UpdatesModule | null> {
  if (loaded) return loaded;
  loaded = import('expo-updates')
    .then((m) => (m.isEnabled ? m : null))
    .catch(() => null);
  return loaded;
}

/** Look for a newer bundle and download it. Returns 'downloaded' when a restart
    would apply one, 'none' when this is already the newest, and 'unsupported'
    when updates are disabled in this build (a development client, or the web). */
export async function checkForUpdate(): Promise<UpdateResult> {
  const U = await load();
  if (!U) return 'unsupported';
  try {
    const check = await U.checkForUpdateAsync();
    if (!check.isAvailable) return 'none';
    const fetched = await U.fetchUpdateAsync();
    return fetched.isNew ? 'downloaded' : 'none';
  } catch {
    return 'unsupported';
  }
}

/** Restart into the downloaded bundle. */
export async function applyUpdate(): Promise<void> {
  const U = await load();
  if (!U) return;
  try {
    await U.reloadAsync();
  } catch {
    // Nothing to do: the update applies on the next launch anyway.
  }
}

/** What is running: an update's id when one is, the built-in bundle when not. */
export function runningUpdate(): string {
  try {
    // `updateId` is null for the bundle baked into the APK.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const id = (require('expo-updates') as { updateId?: string | null }).updateId;
    return id ? `update ${id.slice(0, 8)}` : 'built-in bundle';
  } catch {
    return 'built-in bundle';
  }
}

/** The update the app is running, for the Settings row. */
export function runningUpdateDetail(): RunningUpdate | null {
  try {
    const U = require('expo-updates') as {
      isEnabled?: boolean;
      updateId?: string | null;
      createdAt?: Date | null;
      isEmbeddedLaunch?: boolean;
    };
    if (!U.isEnabled) return null;
    return { id: U.updateId ?? null, created: U.createdAt ?? null, embedded: U.isEmbeddedLaunch ?? true };
  } catch {
    return null;
  }
}

/** What the last launch check heard, kept so the phone can answer "is it even
    asking?" itself. A check that finds nothing used to leave no trace at all,
    which makes "the update never arrives" indistinguishable from "the app never
    looked" without a laptop and a log. */
export interface LaunchCheck {
  outcome: UpdateResult | 'error';
  at: number;
  detail?: string;
}

const LAST_KEY = 'allfold.updateLastCheck';

export function lastLaunchCheck(store: KeyValueStore): LaunchCheck | null {
  const raw = readJson<LaunchCheck | null>(store, LAST_KEY, null);
  return raw && typeof raw.at === 'number' ? raw : null;
}

function remember(store: KeyValueStore, outcome: LaunchCheck['outcome'], detail?: string): void {
  const before = lastLaunchCheck(store)?.outcome;
  store.set(LAST_KEY, JSON.stringify({ outcome, at: Date.now(), ...(detail ? { detail } : {}) }));
  // A line per *change*, not per launch: "asked, nothing new" twice a day is
  // noise, but the first time it starts answering differently is the answer.
  if (before !== outcome) logDiagnostic('updates', `launch check: ${outcome}${detail ? ` — ${detail}` : ''}`);
}

/** Which channel and runtime this *binary* is on — the two things that decide
    whether a published update is offered at all. A phone built for `preview` at
    runtime 0.2.2 will never see an update published at 0.3.0, and until this
    existed nothing on the device said either number. */
export function updatesInfo(): { enabled: boolean; channel: string | null; runtime: string | null } | null {
  try {
    const U = require('expo-updates') as {
      isEnabled?: boolean;
      channel?: string;
      runtimeVersion?: string;
      releaseChannel?: string;
    };
    return {
      enabled: U.isEnabled !== false,
      channel: U.channel ?? U.releaseChannel ?? null,
      runtime: U.runtimeVersion ?? null,
    };
  } catch {
    return null;
  }
}

/** When a fetch last *succeeded*, written between the download and the restart,
    so a bundle that fails to start is not fetched into a loop. */
const ATTEMPT_KEY = 'allfold.updateAttempt';
/** Long enough that a relaunch during the same minute does not re-fetch what is
    already downloaded, short enough that a genuinely stuck phone recovers. */
const ATTEMPT_GAP_MS = 5 * 60_000;

/** Fetch and apply a newer bundle as the app opens — and again when it comes back
    to the foreground, so a phone left open for days is not stuck on one bundle.
 *
 * The default policy already asks on launch, but it *loads the cached bundle
 * first* and downloads in the background — so a freshly published update needs
 * one launch to download and a second to appear. Publishing and then opening the
 * app twice in a row lands inside that window and looks exactly like "the changes
 * never arrived". This closes it: if a newer bundle is waiting, the app fetches
 * it and restarts into it on the same launch.
 *
 * Best-effort throughout. A phone with no network, a check that fails, an update
 * that will not fetch — none of them may delay or block opening the app, and a
 * bundle that fails to start is not retried into a loop (the timestamp is written
 * before the reload, and expo-updates itself rolls a bad update back). */
export async function autoUpdateOnLaunch(store: KeyValueStore): Promise<void> {
  const U = await load();
  if (!U) {
    remember(store, 'unsupported', 'expo-updates is off in this build');
    return;
  }
  if (Date.now() - readNumber(store, ATTEMPT_KEY, 0) < ATTEMPT_GAP_MS) return;
  try {
    const check = await U.checkForUpdateAsync();
    if (!check.isAvailable) {
      remember(store, 'none');
      return;
    }
    const fetched = await U.fetchUpdateAsync();
    if (!fetched.isNew) {
      remember(store, 'none', 'fetched, but not newer');
      return;
    }
    // Written here, not before the download: a fetch that fails or is
    // interrupted (the user closes the app, the network drops) must be retried
    // on the next launch, not locked out for five minutes — which is exactly how
    // a phone ends up needing two opens.
    store.set(ATTEMPT_KEY, String(Date.now()));
    remember(store, 'downloaded');
    await U.reloadAsync();
  } catch (e) {
    remember(store, 'error', technicalDetail(e));
    // The app carries on either way; the reason goes to DIAGNOSTICS so "the
    // update never arrives" can be answered instead of guessed at.
    logDiagnostic('updates', `launch update failed: ${technicalDetail(e)}`);
  }
}
