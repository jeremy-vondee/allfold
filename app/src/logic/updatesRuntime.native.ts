/* The device copy: EAS Update's own state. `isEnabled` is false in Expo Go and
   in a dev build, where updates are not the delivery mechanism — reporting that
   plainly is better than a button that appears to work. */

import * as Updates from 'expo-updates';
import { readNumber, type KeyValueStore } from './storage';
import type { RunningBuild, UpdateCheck } from './updates';

/** When the launch check last fetched an update. Written *before* the reload, so
    a bundle that fails to start cannot be fetched into a restart loop. */
const ATTEMPT_KEY = 'allfold.updateAttempt';
/** Long enough that a relaunch during the same minute does not re-fetch what is
    already downloaded, short enough that a genuinely stuck phone recovers. */
const ATTEMPT_GAP_MS = 5 * 60_000;

export function runningBuild(): RunningBuild | null {
  if (!Updates.isEnabled) return null;
  return {
    id: Updates.updateId ?? null,
    created: Updates.createdAt ?? null,
    embedded: Updates.isEmbeddedLaunch,
  };
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!Updates.isEnabled) return 'unsupported';
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return 'current';
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
    return 'applied';
  } catch {
    return 'failed';
  }
}

/** Fetch and apply a newer bundle as the app opens.
 *
 * `checkAutomatically: ON_LOAD` already asks on launch, but it *loads the cached
 * bundle first* and downloads in the background — so a freshly published update
 * needs one launch to download and a second to appear. Publishing and then
 * opening the app twice in a row lands inside that window and looks exactly like
 * "the changes never arrived". This closes it: if a newer bundle is waiting, the
 * app fetches it and restarts into it on the same launch.
 *
 * Best-effort throughout. A phone with no network, a check that fails, an update
 * that will not fetch — none of them may delay or block opening the app, and a
 * bundle that fails to start is not retried into a loop (the timestamp is
 * written before the reload, and expo-updates itself rolls a bad update back).
 *
 * The store is passed in rather than opened here: `SecurityProvider` is the only
 * place allowed to open the platform backend (`tests/storageSeam.test.mjs`), so
 * this takes the one it hands out. */
export async function autoUpdateOnLaunch(store: KeyValueStore): Promise<void> {
  if (!Updates.isEnabled) return;
  if (Date.now() - readNumber(store, ATTEMPT_KEY, 0) < ATTEMPT_GAP_MS) return;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return;
    store.set(ATTEMPT_KEY, String(Date.now()));
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
  } catch {
    // Silent on purpose: this runs behind the app the user is already using.
  }
}
