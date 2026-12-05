/* The device copy: EAS Update's own state. `isEnabled` is false in Expo Go and
   in a dev build, where updates are not the delivery mechanism — reporting that
   plainly is better than a button that appears to work. */

import * as Updates from 'expo-updates';
import type { RunningBuild, UpdateCheck } from './updates';

export function runningBuild(): RunningBuild | null {
  if (!Updates.isEnabled) return null;
  return {
    id: Updates.updateId ?? null,
    created: Updates.createdAt ?? null,
    embedded: Updates.isEmbeddedLaunch,
  };
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!Updates.isEnabled) return 'unsupported';
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return 'current';
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
    return 'applied';
  } catch {
    return 'failed';
  }
}
