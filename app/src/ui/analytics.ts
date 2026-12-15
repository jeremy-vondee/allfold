/* Allfold — the analytics transport in a browser: PostHog's web SDK.

   The device copy (`analytics.native.ts`) uses the React Native SDK, which is
   native code; Metro picks the file, so the store imports one name and never
   asks which platform it is on.

   Autocapture, pageviews and session recording are all off. A browser recording
   of this app is a recording of someone's money, and an autocaptured click
   carries the element's text — which is a balance. What is sent is the closed
   list in `logic/analytics.ts`: an event name, a route name, a platform, a
   version, a bucketed count. Uncaught exceptions are reported, because a crash
   is the half a user cannot describe. */

import posthog from 'posthog-js';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { sanitise, type Props } from '../logic/analytics';

interface Extra {
  posthogKey?: string;
  posthogHost?: string;
}

/* `expoConfig` is populated on a device but can be absent in a web build, where
   the config arrives as `manifest` (babel-preset-expo's `APP_MANIFEST`). Read
   both, in that order. */
function extra(): Extra {
  const c = Constants as unknown as {
    expoConfig?: { extra?: Extra };
    manifest?: { extra?: Extra };
  };
  return (c.expoConfig?.extra ?? c.manifest?.extra ?? {}) as Extra;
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

let started = false;

export function initAnalytics(consent: boolean): void {
  if (started || !analyticsAvailable()) return;
  started = true;
  try {
    posthog.init(analyticsKey(), {
      api_host: analyticsHost(),
      // Nothing is watched; the app says what happened.
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      // A recording of this app is a recording of someone's money.
      disable_session_recording: true,
      enable_recording_console_log: false,
      mask_all_text: true,
      mask_all_element_attributes: true,
      // No person is built: a report cannot be joined to a later sign-in.
      person_profiles: 'identified_only',
      // Uncaught errors and unhandled rejections, which a user cannot report.
      capture_exceptions: true,
      opt_out_capturing_by_default: !consent,
      // No flags are used, so an opted-out install makes no request at all.
      advanced_disable_flags: true,
    });
  } catch {
    started = false;
  }
}

export function setConsent(consent: boolean): void {
  if (!started) {
    initAnalytics(consent);
    return;
  }
  try {
    if (consent) posthog.opt_in_capturing();
    else posthog.opt_out_capturing();
  } catch {
    /* A report is never worth a crash. */
  }
}

export function track(name: string, props: Props = {}): void {
  const safe = sanitise(name, props);
  if (!safe || !started) return;
  try {
    posthog.capture(safe.event, safe.properties);
  } catch {
    /* As above. */
  }
}

export function captureException(error: unknown, where: string): void {
  if (!started) return;
  try {
    posthog.captureException(error instanceof Error ? error : new Error(String(error)), { where });
  } catch {
    /* As above. */
  }
}

/** The web SDK sends on its own timer and on `pagehide`; there is nothing to
    push, and an invented event to force it would be noise in the data. */
export function flushAnalytics(): void {}

export function contextProps(): Props {
  return { platform: Platform.OS, version: Constants.expoConfig?.version ?? 'unknown' };
}
