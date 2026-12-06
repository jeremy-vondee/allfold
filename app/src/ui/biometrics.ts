/* Allfold — asking the device to confirm it is the owner.

   Optional on purpose. `expo-local-authentication` is a native module, so a
   binary built before it existed (an older APK receiving an over-the-air update)
   must still run: the module is required lazily inside a try/catch, because a
   top-level import would take the whole bundle down on that binary. Where it is
   missing — the web, or an older build — the lock screen opens on the tap, and
   the lock is a privacy screen rather than a credential. Saying so is better
   than pretending a prompt happened.

   The prompt is the phone's: `disableDeviceFallback` decides whether its own
   PIN may stand in for a fingerprint or a face (see `logic/unlock.ts`). The
   readiness gate is the *device credential* level, not the biometric one — a
   phone with a PIN and no fingerprint enrolled can still be asked, and skipping
   it there left the lock opening on a tap while claiming to be locked. */

interface LocalAuth {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  /** 0 = nothing set up, 1 = PIN or pattern, 2 = weak biometric, 3 = strong. */
  getEnrolledLevelAsync?(): Promise<number>;
  /** 1 = fingerprint, 2 = face, 3 = iris. Absent on an older module. */
  supportedAuthenticationTypesAsync?(): Promise<number[]>;
  authenticateAsync(options: {
    promptMessage: string;
    cancelLabel?: string;
    disableDeviceFallback?: boolean;
  }): Promise<{ success: boolean; error?: string }>;
}

/** The phone can ask *somebody*: a biometric is enrolled, or a PIN exists. */
async function canAsk(mod: LocalAuth): Promise<boolean> {
  try {
    if (typeof mod.getEnrolledLevelAsync === 'function') {
      return (await mod.getEnrolledLevelAsync()) > 0;
    }
    return (await mod.hasHardwareAsync()) && (await mod.isEnrolledAsync());
  } catch {
    return false;
  }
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

export type BiometricKind = 'fingerprint' | 'face' | null;

/** Which biometric this phone has, so the lock screen can say "Scan your
    fingerprint" or "Scan your face" rather than both. `null` when this build or
    this phone cannot say — the copy then names neither. */
export async function biometricKind(): Promise<BiometricKind> {
  const mod = load();
  if (!mod || typeof mod.supportedAuthenticationTypesAsync !== 'function') return null;
  try {
    const types = await mod.supportedAuthenticationTypesAsync();
    if (types.includes(2)) return 'face';
    if (types.includes(1)) return 'fingerprint';
    return null;
  } catch {
    return null;
  }
}

/** Ask the device to confirm the user.

    Resolves `true` when they passed, `false` when they cancelled or failed, and
    `null` when this build or this phone cannot ask at all — which the caller
    must treat as "no check available", never as a pass. */
export async function confirmDevice(
  promptMessage: string,
  opts: { allowDevicePin?: boolean } = {},
): Promise<boolean | null> {
  const mod = load();
  if (!mod) return null;
  try {
    if (!(await canAsk(mod))) return null;
    const result = await mod.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      // `true` drops the phone's PIN button: strictly a fingerprint or a face.
      disableDeviceFallback: opts.allowDevicePin === false,
    });
    // A phone that turned out to have nothing enrolled is "cannot ask", not a
    // refusal — the caller draws its own conclusion either way, but a `false`
    // would tell the user they failed a check that never happened.
    if (result.error === 'not_enrolled' || result.error === 'not_available') return null;
    return result.success === true;
  } catch {
    return null;
  }
}
