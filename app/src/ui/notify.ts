/* Allfold — delivering a notice, on the web.

   `logic/notify.ts` decides *what* is due; this file is the part that needs a
   browser: asking the user's permission, showing a notice, and remembering which
   ones have already gone out so the same one is not repeated on every open.

   Web-only by nature, like `download.ts`. On native there is no
   `window.Notification`, so every function here is a quiet no-op and the caller
   simply finds nothing was shown. Nothing here reads the ledger or decides
   anything; it only carries out a decision the pure rules already made. */

import { Platform } from 'react-native';

import type { Notice, ScheduledNotice } from '../logic/notify';
import type { KeyValueStore } from '../logic/storage';

/** Where the keys of notices already shown are remembered. */
const FIRED_KEY = 'allfold.notified';

/** Whether this build can show a notification at all. */
export function canNotify(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window;
}

export type Permission = 'default' | 'granted' | 'denied' | 'unsupported';

/** The current permission, without asking. `unsupported` covers native and any
    browser that has no Notification API. */
export function notificationPermission(): Permission {
  if (!canNotify()) return 'unsupported';
  return window.Notification.permission as Permission;
}

/** Re-read the permission. On the web this is the same synchronous read, wrapped
    so both platforms answer the same shape — the caller does not branch. */
export async function refreshPermission(): Promise<Permission> {
  return notificationPermission();
}

/** Nothing to do on the web: a browser has no scheduler that survives the tab
    being closed, so a future-dated reminder has no one to hold it. The in-app
    sheet still lists it when the app is next opened, and Settings says so. */
export async function syncScheduled(_plan: ScheduledNotice[], _store: KeyValueStore): Promise<number> {
  return 0;
}

/** One reminder, now, through the channel this platform actually has.

    A browser has no scheduler that survives the tab being closed, so there is
    nothing to fire five seconds out — it raises one notice immediately instead,
    which is the whole of what the web can test. A phone schedules a real
    date-triggered one five seconds out, because that is the path a duplicate
    queue would leak. False means nothing could be shown (no permission). */
export async function testReminder(): Promise<boolean> {
  if (!canNotify()) return false;
  if (window.Notification.permission !== 'granted') {
    const asked = await requestNotificationPermission();
    if (asked !== 'granted') return false;
  }
  return showNotice({
    type: 'test',
    key: 'test:reminder',
    title: 'Allfold test reminder',
    body: 'If you see this once, reminders are working.',
    route: '',
  });
}

/** Ask the user to allow notifications. Must be called from a user gesture — a
    browser ignores (or blocks) a permission request that arrives on its own, so
    the only caller is the switch the user just flipped. Returns the permission
    afterwards, so the caller can say "allowed" or "blocked". */
export async function requestNotificationPermission(): Promise<Permission> {
  if (!canNotify()) return 'unsupported';
  try {
    return (await window.Notification.requestPermission()) as Permission;
  } catch {
    return 'denied';
  }
}

/** The keys already announced. A value that will not parse is treated as empty
    rather than thrown, the same defensive rule `storage.ts` uses: a corrupt
    preference must not stop the app from opening. */
export function readFired(store: KeyValueStore): Set<string> {
  const raw = store.get(FIRED_KEY);
  if (!raw) return new Set();
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

/** Remember that these keys have been announced. */
export function writeFired(store: KeyValueStore, keys: Iterable<string>): void {
  store.set(FIRED_KEY, JSON.stringify([...keys]));
}

/** Show one notice. Returns false when it could not be shown — no permission, no
    browser, or the constructor refused — so the caller knows not to record it as
    sent. `tag` is the notice's key, so a repeated notice replaces rather than
    stacks. */
/** The event a clicked notification raises, carrying its route. One name, read
    by `listenForTaps` — a browser notification has no callback that survives the
    page, so the click is bridged through the window. */
const TAP_EVENT = 'allfold:notice-tap';

export function showNotice(notice: Notice): boolean {
  if (!canNotify() || window.Notification.permission !== 'granted') return false;
  try {
    const n = new window.Notification(notice.title, { body: notice.body, tag: notice.key });
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(new CustomEvent(TAP_EVENT, { detail: notice.route }));
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Listen for a notice being opened. Returns an unsubscribe. */
export function listenForTaps(
  cb: (route: string) => void,
  store?: KeyValueStore,
): () => void {
  void cb;
  void store;
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const route = (e as CustomEvent<unknown>).detail;
    if (typeof route === 'string') cb(route);
  };
  window.addEventListener(TAP_EVENT, handler);
  return () => window.removeEventListener(TAP_EVENT, handler);
}

/** Remember keys without showing them — the web twin of the native `remember`,
    used for past-day notices the open-app backlog rule silences. */
export function remember(keys: readonly string[], store: KeyValueStore): void {
  if (!keys.length) return;
  const fired = readFired(store);
  let changed = false;
  for (const key of keys) {
    if (!fired.has(key)) {
      fired.add(key);
      changed = true;
    }
  }
  if (changed) writeFired(store, fired);
}

/** Show every notice that is due and not already announced, then remember the
    ones that went out. Returns how many were shown.

    Only notices that were *actually shown* are recorded. If the permission is
    not granted, nothing is marked, so the same notices are offered again next
    time — which is the honest behaviour: the user has not seen them yet. */
export function deliver(notices: Notice[], store: KeyValueStore): number {
  const fired = readFired(store);
  const fresh = notices.filter((n) => !fired.has(n.key));
  let shown = 0;
  for (const n of fresh) {
    if (showNotice(n)) {
      fired.add(n.key);
      shown += 1;
    }
  }
  if (shown) writeFired(store, fired);
  return shown;
}
