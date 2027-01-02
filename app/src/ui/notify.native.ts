/* Allfold — delivering a notice, on a device.

   `logic/notify.ts` decides *what* is due; this is the part that needs the OS:
   asking permission, raising a real system notification, and remembering which
   ones have already gone out.

   The system notification is **the** channel — there is no in-app sheet — so
   what the OS has been told is remembered in its own set (`SYSTEM_KEY`), and a
   notice is raised once per state change on this platform exactly as it is on
   the web. A reminder handed to the OS ahead of time counts as told from that
   moment (`toldAfterScheduling`), or it would be announced twice: once by the
   OS at the appointed minute and again by the app when it came due.

   - **Nothing is imported at start-up.** `expo-notifications` is loaded on the
     first call, never at module load: a native module that fails to initialise
     must not take the app down with it, which is the lesson the background task
     taught. Everything here degrades to "no system notification" and leaves the
     sheet to do the job. */

import { toldAfterScheduling, type Notice, type ScheduledNotice } from '../logic/notify';
import type { KeyValueStore } from '../logic/storage';

/** The keys the user has acknowledged. Shared with the web copy. */
const FIRED_KEY = 'allfold.notified';
/** The keys the OS has already been told about. */
const SYSTEM_KEY = 'allfold.notified.system';
/* A channel's sound is fixed the moment it is created: Android ignores a later
   update that tries to add one. The id carries its version for that reason, so
   an install that already has `reminders` (silent) gets `reminders-v2` (with a
   sound) instead of a channel that stays quiet for ever. */
const CHANNEL = 'reminders-v2';
/** What the last sync scheduled, so an unchanged plan is not torn down and
    rebuilt on every ledger edit. */
const SCHEDULED_SIG_KEY = 'allfold.notified.scheduled.sig';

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
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      if (N.setNotificationChannelAsync) {
        await N.setNotificationChannelAsync(CHANNEL, {
          name: 'Reminders',
          importance: N.AndroidImportance?.HIGH,
          sound: 'default',
          /* Both, always. The phone's own ringer decides which of the two it
             uses: on ring it sounds, on vibrate it buzzes, on silent it does
             neither. The app never overrides that — it only makes sure there is
             something to play and something to buzz. */
          enableVibrate: true,
          vibrationPattern: [0, 250, 250, 250],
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

/** Read the permission again and report it.

    Needed because the first read happens before the user has been asked, and
    nothing re-renders when it lands: without this, Settings keeps saying "allow
    notifications" after the OS has granted them — and, worse, says nothing at
    all when the user granted them from Android's own settings while the app was
    in the background. Called on mount and whenever the app returns to the
    foreground. */
export async function refreshPermission(): Promise<Permission> {
  const N = await prepare();
  if (!N) return 'unsupported';
  try {
    cached = permissionOf(await N.getPermissionsAsync());
  } catch {
    // Keep the last answer rather than inventing one.
  }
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
        content: {
          title: notice.title,
          body: notice.body,
          sound: 'default',
          data: { key: notice.key, route: notice.route },
        },
        trigger: null,
      });
    } catch {
      // Nothing to do: the in-app sheet is still there.
    }
  });
  return true;
}

/** Hand the future-dated notices to the OS, so they arrive with the app closed.

    Android and iOS both keep their own queue of local notifications; this
    replaces ours with the plan the data currently implies. Replacing matters
    because a payment's date, the lead time and the ledger all move — a stale
    reminder for a payment the user already made is worse than no reminder.

    The plan's signature is remembered, so an edit that does not change any
    reminder costs nothing: tearing the queue down and rebuilding it on every
    keystroke in a budget would be both wasteful and racy.

    Everything is best-effort. A device that refuses (no permission, a platform
    limit on pending notifications) leaves the in-app sheet untouched, which is
    the fallback everywhere else in this file. */
export function syncScheduled(plan: ScheduledNotice[], store: KeyValueStore): Promise<number> {
  /* One sync at a time, and the signature read *inside* the queue.
     The caller runs on every dataset change, and a launch produces three in a
     burst — the ledger, the quotes and the dividends. Unguarded, all three read
     the same stale signature, all three handed the OS the same reminder, and
     only the last one's ids were written down: the other two were orphaned and
     fired too. That is one nudge arriving three times, which is what a user
     reports as "the notice came three times". */
  const run = queue.then(() => syncOnce(plan, store)).catch(() => 0);
  queue = run;
  return run;
}

/** The queue `syncScheduled` runs on. Never rejects, so one failure cannot stop
    the next plan. */
let queue: Promise<number> = Promise.resolve(0);

async function syncOnce(plan: ScheduledNotice[], store: KeyValueStore): Promise<number> {
  const sig = JSON.stringify(plan.map((n) => [n.key, n.at, n.title, n.body]));
  if (store.get(SCHEDULED_SIG_KEY) === sig) return 0;
  const N = await prepare();
  if (!N) return 0;

  /* The plan *is* the queue, so it is cleared whole rather than by remembered
     ids. Cancelling only the ids this app wrote down left every id it had lost
     track of — a kill between scheduling and the write, or a run from before the
     queue above existed — firing alongside the new plan. The app schedules
     nothing it does not own, so there is nothing here to spare. */
  try {
    await N.cancelAllScheduledNotificationsAsync();
  } catch {
    // A platform without it still gets the plan added, just not replaced.
  }

  const ids: string[] = [];
  const type = N.SchedulableTriggerInputTypes?.DATE ?? 'date';
  for (const n of plan) {
    try {
      const id = await N.scheduleNotificationAsync({
        content: { title: n.title, body: n.body, sound: 'default', data: { key: n.key, route: n.route } },
        // `as never`: the trigger union is narrow in the typings and wide at
        // runtime, and the fallback above covers the SDKs that spell it 'date'.
        trigger: { type, date: new Date(n.at) } as never,
      });
      ids.push(id);
    } catch {
      // One reminder the OS would not take must not stop the rest.
    }
  }
  // What the OS now holds is also "already told": without this the same reminder
  // is posted a second time by `deliver` the moment it comes due.
  writeSet(store, SYSTEM_KEY, toldAfterScheduling(readSet(store, SYSTEM_KEY), plan));
  store.set(SCHEDULED_SIG_KEY, sig);
  return ids.length;
}

/** One reminder, five seconds out, so the queue can be checked by hand.

    This is the only way to see the duplicate-queue bug on a device without
    waiting for a real reminder at its real time: it goes through the same
    date-trigger path as `syncScheduled` (clear the queue, schedule one), so a
    leak shows up as more than one banner. The title names the count the user
    should see, because "did I get one?" is hard to answer about a banner that
    looks like every other one. */
export async function testReminder(): Promise<boolean> {
  const N = await prepare();
  if (!N) return false;
  if (cached !== 'granted') {
    const asked = await requestNotificationPermission();
    if (asked !== 'granted') return false;
  }
  try {
    await N.cancelAllScheduledNotificationsAsync();
    const type = N.SchedulableTriggerInputTypes?.DATE ?? 'date';
    await N.scheduleNotificationAsync({
      content: {
        title: 'Allfold test reminder',
        body: 'If you see this once, reminders are working.',
        sound: 'default',
        data: { key: 'test:reminder', route: '' },
      },
      trigger: { type, date: new Date(Date.now() + 5000) } as never,
    });
    return true;
  } catch {
    return false;
  }
}

/** Remember notice keys without posting them. The open-app backlog rule uses
    this for reminders whose day has already passed: they must never burst onto
    the screen days late, but they go into the same told set as posted notices so
    every later path treats them as handled. */
export function remember(keys: readonly string[], store: KeyValueStore): void {
  if (!keys.length) return;
  const told = readSet(store, SYSTEM_KEY);
  let changed = false;
  for (const key of keys) {
    if (!told.has(key)) {
      told.add(key);
      changed = true;
    }
  }
  if (changed) writeSet(store, SYSTEM_KEY, told);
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

/** Listen for the user opening a notification, and hand back the route it
    carries. Returns an unsubscribe.

    The cold start is covered as well: a tap that *launches* the app delivers its
    response before anything in the tree is mounted, so the last response is
    replayed once on subscription. Replaying the same response twice is the
    caller's problem to absorb (it remembers the identifier), not this file's —
    a listener that silently swallowed a second genuine tap would be worse. */
/** The notifications already opened, so a replay opens each one once. Without
    this the cold-start replay (`getLastNotificationResponseAsync`) sends the
    user back to yesterday's tap on every launch. */
const OPENED_KEY = 'allfold.notified.opened';

/** This session's, always. The store is the app's own (`Security` hands it in),
    never a backend opened here — the storage seam is the security gate's to
    cross, and a second opener would bypass the seal. */
const sessionOpened = new Set<string>();

function openedIds(store?: KeyValueStore): Set<string> {
  const out = new Set(sessionOpened);
  if (!store) return out;
  try {
    const raw = store.get(OPENED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    for (const id of Array.isArray(arr) ? arr : []) if (typeof id === 'string') out.add(id);
  } catch {
    // An unreadable list only costs a replay.
  }
  return out;
}

function markOpened(id: string, store?: KeyValueStore): void {
  sessionOpened.add(id);
  if (!store) return;
  try {
    store.set(OPENED_KEY, JSON.stringify([...openedIds(store)].slice(-50)));
  } catch {
    // The route still opens; it may open again on the next launch.
  }
}

export function listenForTaps(cb: (route: string) => void, store?: KeyValueStore): () => void {
  let sub: { remove: () => void } | null = null;
  let cancelled = false;
  void prepare().then(async (N) => {
    if (!N || cancelled) return;
    const handle = (res: unknown) => {
      const req = (res as { notification?: { request?: { identifier?: string; content?: { data?: { route?: unknown } } } } })
        ?.notification?.request;
      const route = req?.content?.data?.route;
      if (typeof route !== 'string') return;
      const id = req?.identifier;
      if (id) {
        if (openedIds(store).has(id)) return;
        markOpened(id, store);
      }
      cb(route);
    };
    try {
      const last = await N.getLastNotificationResponseAsync?.();
      if (last) handle(last);
    } catch {
      // No response to replay: the app was opened by its icon, not a notice.
    }
    sub = N.addNotificationResponseReceivedListener(handle);
  });
  return () => {
    cancelled = true;
    sub?.remove();
  };
}
