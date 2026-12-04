/* Allfold — getting a new build of the app, on a device.

   The app ships as an APK with `expo-updates`, so a JavaScript change can reach
   an installed copy without a new install. The default policy checks on launch
   and applies what it found on the *next* launch — correct, and invisible, which
   is why it reads as "updates do not work" when someone is watching for one.
   This seam makes it something the user can do: check now, and restart into it.

   Loaded lazily, like every other native module here: a build without
   expo-updates must still open. */

export type UpdateResult = 'none' | 'downloaded' | 'unsupported';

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
