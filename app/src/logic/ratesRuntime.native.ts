/* PROBE BUILD — not for merge.

   Rates on a device with no SQLite and no background task: an in-memory cache, and
   nothing registered with the OS. `expo-sqlite`, `expo-background-task` and
   `expo-task-manager` are removed from this build, because each installs native
   code when it is imported and any of them could be what stops the app opening. */

import type { Rates, RatesCache } from './rates.ts';

let held: Rates | null = null;

export function ratesCache(): RatesCache {
  return {
    async load() {
      return held;
    },
    async save(rates) {
      held = rates;
    },
  };
}

export function installRatesBackgroundTask(): void {}
