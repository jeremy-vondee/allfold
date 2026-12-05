/* The web copy: a browser always loads whatever `dist/` holds, so there is no
   update to check for and nothing to report. `null` means "no update story
   here", and the screen says so rather than showing an empty row. */

import type { KeyValueStore } from './storage';
import type { RunningBuild, UpdateCheck } from './updates';

export function runningBuild(): RunningBuild | null {
  return null;
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  return 'unsupported';
}

/** Nothing to do on the web: the browser loads whatever `dist/` holds. */
export async function autoUpdateOnLaunch(_store: KeyValueStore): Promise<void> {}
