/* Allfold — getting a new build of the app, on the web.

   The browser copy: a web build is served from a URL, so a reload is the update.
   Nothing to check, nothing to fetch — the seam exists so the Settings row can
   ask one question on both platforms. */

import type { KeyValueStore } from '../logic/storage';

export type UpdateResult = 'none' | 'downloaded' | 'unsupported';

export interface RunningUpdate {
  id: string | null;
  created: Date | null;
  embedded: boolean;
}

export interface LaunchCheck {
  outcome: UpdateResult | 'error';
  at: number;
  detail?: string;
}

export async function checkForUpdate(): Promise<UpdateResult> {
  return 'unsupported';
}

export async function applyUpdate(): Promise<void> {}

/** A short description of what is running. On the web the bundle is whatever the
    server sent, so there is no id to name. */
export function runningUpdate(): string {
  return 'web build';
}

/** The browser always loads whatever the server holds, so there is no update to
    name — the row says so rather than showing an empty value. */
export function runningUpdateDetail(): RunningUpdate | null {
  return null;
}

/** Nothing to do on the web. */
export async function autoUpdateOnLaunch(_store: KeyValueStore): Promise<void> {}

/** No channel or runtime on the web: the server always sends the newest bundle. */
export function updatesInfo(): { enabled: boolean; channel: string | null; runtime: string | null } | null {
  return null;
}

/** No launch check happens on the web, so there is nothing to have heard. */
export function lastLaunchCheck(_store: KeyValueStore): LaunchCheck | null {
  return null;
}
