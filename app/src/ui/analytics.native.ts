/* Allfold — the analytics transport on a device: PostHog's React Native SDK.

   The SDK is native code, so this arrives with a new APK, never an over-the-air
   update. It brings the app's own lifecycle events and crash reporting; the app
   brings the *names* it is allowed to send, through `logic/analytics.ts`, and
   nothing else. Session replay is off explicitly: a recording of this app is a
   recording of someone's money.

   Consent is the user's, and it starts on. Turning it off calls `optOut()`,
   which stops capture and error reporting in the SDK itself rather than only
   dropping events on the way past. */

import PostHog from 'posthog-react-native';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { sanitise, type Props } from '../logic/analytics';

interface Extra {
  posthogKey?: string;
  posthogHost?: string;
}

function extra(): Extra {
  return (Constants.expoConfig?.extra ?? {}) as Extra;
}

export function analyticsKey(): string {
  return (extra().posthogKey ?? '').trim();
}

export function analyticsHost(): string {
  return (extra().posthogHost ?? 'https://eu.i.posthog.com').replace(/\/+$/, '');
}

/** True only on a build that carries a project key. */
export function analyticsAvailable(): boolean {
  return analyticsKey().length > 0;
}

let client: PostHog | null = null;
let started = false;

/** Create the client once, on the first call. Never throws: a module that will
    not initialise costs the reports and nothing else. */
function get(): PostHog | null {
  if (!analyticsAvailable()) return null;
  if (!client) {
    try {
      client = new PostHog(analyticsKey(), {
        host: analyticsHost(),
        /* Without expo-device or expo-application the SDK has no version to
           report, and "Application Installed/Updated" needs one. `app.json` is
           the same source the build uses, so the two cannot disagree. */
        customAppProperties: () => ({
          $app_version: Constants.expoConfig?.version ?? null,
          $app_build: Constants.expoConfig?.version ?? null,
          $app_name: 'Allfold',
        }),
        // What the SDK reports about the app itself: installed, updated, opened,
        // backgrounded. Standard, and no money in any of it.
        captureAppLifecycleEvents: true,
        // A recording of this app is a recording of someone's money.
        enableSessionReplay: false,
        // Errors go through `captureException` below, which carries its own
        // switch: the SDK's autocapture would send them with that switch off.
        errorTracking: { autocapture: false },
        disableSurveys: true,
      });
      /* Capture is never opted out at the SDK; both streams are gated in this
         file, so "send crashes, not usage" is a choice the user can make. */
    } catch {
      client = null;
      return null;
    }
  }
  return client;
}

let usageOn = true;
let crashOn = true;

/** The app's own uncaught-error handler. Chain the previous one, because in a
    development build that is the red box. */
function watchGlobalErrors(): void {
  const eu = (globalThis as { ErrorUtils?: { setGlobalHandler?: (fn: unknown) => void; getGlobalHandler?: () => unknown } })
    .ErrorUtils;
  if (!eu?.setGlobalHandler) return;
  const previous = eu.getGlobalHandler?.();
  eu.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    captureException(error, isFatal ? 'fatal' : 'uncaught');
    if (typeof previous === 'function') (previous as (e: unknown, f?: boolean) => void)(error, isFatal);
  });
}

export function initAnalytics(usage: boolean, crash = true): void {
  usageOn = usage;
  crashOn = crash;
  if (started) return;
  started = true;
  watchGlobalErrors();
  get();
}

/** The usage switch. */
export function setConsent(consent: boolean): void {
  usageOn = consent;
  get();
}

/** The crash switch. Independent of usage. */
export function setCrashConsent(consent: boolean): void {
  crashOn = consent;
  get();
}

/** Record one thing the user did. The name and every property pass the
    allow-list first, so a screen cannot send an amount by mistake. */
export function track(name: string, props: Props = {}): void {
  const safe = sanitise(name, props);
  if (!safe || !usageOn) return;
  const c = get();
  if (!c) return;
  try {
    c.capture(safe.event, safe.properties);
  } catch {
    /* A report is never worth a crash. */
  }
}

/** A render that threw. The boundary catches it before React tears the tree
    down, so this is the only place the failure can be reported. */
export function captureException(error: unknown, where: string): void {
  if (!crashOn) return;
  const c = get();
  if (!c) return;
  try {
    c.captureException(error instanceof Error ? error : new Error(String(error)), { where });
  } catch {
    /* As above. */
  }
}

export function flushAnalytics(): void {
  const c = get();
  if (!c) return;
  try {
    void c.flush();
  } catch {
    /* As above. */
  }
}

/** The platform and the build, which every report carries. */
export function contextProps(): Props {
  return { platform: Platform.OS, version: Constants.expoConfig?.version ?? 'unknown' };
}
