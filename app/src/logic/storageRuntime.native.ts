/* PROBE BUILD — not for merge.

   The device store with SQLite taken out. `expo-sqlite` is the only native module
   the app touches during its first render, and its JSI binding installs when the
   module is imported — before any of our code can guard anything. If the app opens
   with this file, that import is what was killing it.

   The ledger then lives in memory: it works for as long as the app is open and
   does not survive a relaunch. */

import { memoryStore, type KeyValueStore } from './storage.ts';

export function defaultStore(): KeyValueStore {
  return memoryStore();
}
