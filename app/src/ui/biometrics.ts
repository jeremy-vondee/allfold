/* Allfold — asking the device to confirm it is the owner.

   Optional on purpose. `expo-local-authentication` is a native module, so a
   binary built before it existed (an older APK receiving an over-the-air update)
   must still run: the module is required lazily inside a try/catch, because a
   top-level import would take the whole bundle down on that binary. Where it is
   missing — the web, or an older build — the lock screen opens on the tap, and
   the lock is a privacy screen rather than a credential. Saying so is better
   than pretending a prompt happened.

   `disableDeviceFallback: false` is what makes "PIN or biometrics" true: the OS
   offers its own device-credential fallback, so a phone with no fingerprint
   enrolled can still confirm with the PIN it already has. */

interface LocalAuth {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  authenticateAsync(options: {
    promptMessage: string;
    cancelLabel?: string;
    disableDeviceFallback?: boolean;
  }): Promise<{ success: boolean }>;
}

function load(): LocalAuth | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-local-authentication') as LocalAuth;
    return typeof mod?.authenticateAsync === 'function' ? mod : null;
  } catch {
    return null;
  }
}

/** Ask the device to confirm the user.

    Resolves `true` when they passed, `false` when they cancelled or failed, and
    `null` when this build or this phone cannot ask at all — which the caller
    must treat as "no check available", never as a pass. */
export async function confirmDevice(promptMessage: string): Promise<boolean | null> {
  const mod = load();
  if (!mod) return null;
  try {
    const hardware = await mod.hasHardwareAsync();
    const enrolled = await mod.isEnrolledAsync();
    if (!hardware || !enrolled) return null;
    const result = await mod.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    return result.success === true;
  } catch {
    return null;
  }
}
