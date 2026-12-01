/* Allfold — delivering a notice, on a device.

   `logic/notify.ts` decides *what* is due; this is the part that needs the OS:
   asking permission, raising a real system notification, and remembering which
   ones have already gone out.

   Two differences from the web copy, both deliberate:

   - **The system notification is in addition to the sheet, not instead of it.**
     On the web a notice that reaches the OS notification centre is recorded as
     shown, so the in-app sheet stays out of the way. Here the sheet is the app's
     own, always-present channel — the user asked for the reminder to arrive as a
     real notification *as well* — so what the OS has been told is remembered in
     its own set (`SYSTEM_KEY`) and the sheet still lists everything unacknowledged.
     Acknowledging in the sheet writes the same set the web copy uses, so a
     dismissed reminder is not raised again on either channel.

   - **Nothing is imported at start-up.** `expo-notifications` is loaded on the
     first call, never at module load: a native module that fails to initialise
     must not take the app down with it, which is the lesson the background task
     taught. Everything here degrades to "no system notification" and leaves the
     sheet to do the job. */

import type { Notice } from '../logic/notify';
import type { KeyValueStore } from '../logic/storage';

/** The keys the user has acknowledged. Shared with the web copy. */
const FIRED_KEY = 'allfold.notified';
/** The keys the OS has already been told about. */
const SYSTEM_KEY = 'allfold.notified.system';
const CHANNEL = 'reminders';

export type Permission = 'default' | 'granted' | 'denied' | 'unsupported';

let cached: Permission = 'default';
let ready: Promise<typeof import('expo-notifications') | null> | null = null;

/** Load the module, set the handler and the channel, and read the permission —
    once. Resolves to null when the module cannot be loaded, which is not an
    error: the app simply keeps the in-app sheet. */
function prepare(): Promise<typeof import('expo-notifications') | null> {
  if (ready) return ready;
  ready = import('expo-notifications')
    .then(async (N) => {
      N.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
      if (N.setNotificationChannelAsync) {
        await N.setNotificationChannelAsync(CHANNEL, {
          name: 'Reminders',
          importance: N.AndroidImportance?.DEFAULT,
        });
      }
      cached = permissionOf(await N.getPermissionsAsync());
      return N;
    })
    .catch(() => null);
  return ready;
}

function permissionOf(res: { status?: string; granted?: boolean }): Permission {
  if (res?.granted) return 'granted';
  return res?.status === 'denied' ? 'denied' : 'default';
}

/** Whether this build can show a system notification. True on a device — the
    permission may still be missing, which `notificationPermission` reports. */
export function canNotify(): boolean {
  void prepare();
  return true;
}

/** The permission as last read. Reading it is asynchronous, so this reports the
    cached value and refreshes it in the background; the row in Settings renders
    from this and updates when the read lands. */
export function notificationPermission(): Permission {
  void prepare();
  return cached;
}

/** Ask the OS. Must be called from a user gesture (the Settings switch), which
    is the only caller. */
export async function requestNotificationPermission(): Promise<Permission> {
  const N = await prepare();
  if (!N) return 'unsupported';
  try {
    cached = permissionOf(await N.requestPermissionsAsync());
  } catch {
    cached = 'denied';
  }
  return cached;
}

function readSet(store: KeyValueStore, key: string): Set<string> {
  const raw = store.get(key);
  if (!raw) return new Set();
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeSet(store: KeyValueStore, key: string, keys: Iterable<string>): void {
  store.set(key, JSON.stringify([...keys]));
}

/** The keys the user has acknowledged. */
export function readFired(store: KeyValueStore): Set<string> {
  return readSet(store, FIRED_KEY);
}

export function writeFired(store: KeyValueStore, keys: Iterable<string>): void {
  writeSet(store, FIRED_KEY, keys);
}

/** Raise one notice through the OS. Asynchronous by nature, so the answer is
    optimistic: the notice is due, the sheet will show it regardless. */
export function showNotice(notice: Notice): boolean {
  void prepare().then(async (N) => {
    if (!N) return;
    try {
      await N.scheduleNotificationAsync({
        content: { title: notice.title, body: notice.body, data: { key: notice.key } },
        trigger: null,
      });
    } catch {
      // Nothing to do: the in-app sheet is still there.
    }
  });
  return true;
}

/** Raise every notice that is due and that the OS has not been told about yet.
    `SYSTEM_KEY` rather than `FIRED_KEY`, so the sheet keeps listing them until
    the user acknowledges them. Returns how many were handed to the OS. */
export function deliver(notices: Notice[], store: KeyValueStore): number {
  const acked = readFired(store);
  const told = readSet(store, SYSTEM_KEY);
  const fresh = notices.filter((n) => !acked.has(n.key) && !told.has(n.key));
  for (const n of fresh) {
    showNotice(n);
    told.add(n.key);
  }
  if (fresh.length) writeSet(store, SYSTEM_KEY, told);
  return fresh.length;
}
