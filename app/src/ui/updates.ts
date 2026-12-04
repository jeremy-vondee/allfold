/* Allfold — getting a new build of the app, on the web.

   The browser copy: a web build is served from a URL, so a reload is the update.
   Nothing to check, nothing to fetch — the seam exists so the Settings row can
   ask one question on both platforms. */

export type UpdateResult = 'none' | 'downloaded' | 'unsupported';

export async function checkForUpdate(): Promise<UpdateResult> {
  return 'unsupported';
}

export async function applyUpdate(): Promise<void> {}

/** A short description of what is running. On the web the bundle is whatever the
    server sent, so there is no id to name. */
export function runningUpdate(): string {
  return 'web build';
}
