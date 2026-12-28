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
/** The two switches, kept apart: usage is which screens were seen, crashes are
    what broke. One can be on without the other. */
let usageOn = true;
let crashOn = true;

/** Uncaught errors and unhandled rejections, which a user cannot report for
    themselves. Installed once, and every path goes through `captureException`,
    so the crash switch covers them. */
function watchGlobalErrors(): void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('error', (event) => {
    captureException(event.error ?? new Error(event.message || 'window error'), 'window');
  });
  window.addEventListener('unhandledrejection', (event) => {
    captureException(event.reason instanceof Error ? event.reason : new Error(String(event.reason)), 'promise');
  });
}

export function initAnalytics(usage: boolean, crash = true): void {
  usageOn = usage;
  crashOn = crash;
  if (started || !analyticsAvailable()) return;
  started = true;
  watchGlobalErrors();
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
      // Errors are reported through `captureException` below, which carries its
      // own switch: the SDK's own autocapture would send them even with the
      // crash switch turned off.
      capture_exceptions: false,
      // Capture is never opted out at the SDK: both streams are gated here, so
      // "send crashes, not usage" is a choice the user can actually make. An
      // install with both switches off calls nothing, so it makes no request.
      opt_out_capturing_by_default: false,
      // No flags are used, so an opted-out install makes no request at all.
      advanced_disable_flags: true,
    });
  } catch {
    started = false;
  }
}

export function setConsent(consent: boolean): void {
  usageOn = consent;
  if (!started) initAnalytics(consent, crashOn);
}

/** The crash switch. Independent of usage: turning usage off keeps what broke
    reportable, and turning this off silences the boundary and the global
    handlers without touching events. */
export function setCrashConsent(consent: boolean): void {
  crashOn = consent;
  if (!started) initAnalytics(usageOn, consent);
}

export function track(name: string, props: Props = {}): void {
  const safe = sanitise(name, props);
  if (!safe || !started || !usageOn) return;
  try {
    posthog.capture(safe.event, safe.properties);
  } catch {
    /* As above. */
  }
}

export function captureException(error: unknown, where: string): void {
  if (!started || !crashOn) return;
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
