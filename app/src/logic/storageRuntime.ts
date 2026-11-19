/* Allfold — the platform-specific key/value backend.

   Metro resolves this file on web and `storageRuntime.native.ts` on iOS/Android,
   so a caller imports `defaultStore` and never asks which platform it is on. It
   is the same split `ratesRuntime.ts` makes, for the same reason: the web has
   `localStorage` and a device has SQLite, and the rest of the app should not know.

   This file is also what the node tests load, so it must stay free of native
   imports. */

import { memoryStore, type KeyValueStore } from './storage.ts';

/** The browser's localStorage, or a memory store where it is unavailable.

    The try/catch is not paranoia: Safari in private mode exposes localStorage but
    throws on write, and a thrown error here would take the app down on the first
    preference write. Falling back to memory keeps the session usable — the choice
    simply does not survive a reload. */
export function defaultStore(): KeyValueStore {
  try {
    const probe = '__allfold__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return {
      get: (k) => window.localStorage.getItem(k),
      set: (k, v) => window.localStorage.setItem(k, v),
      remove: (k) => window.localStorage.removeItem(k),
    };
  } catch {
    return memoryStore();
  }
}
