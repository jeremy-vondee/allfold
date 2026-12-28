/* The analytics seam is a *closed* one: this suite proves that a value the app
   is not supposed to send cannot leave even if a screen passes it by mistake,
   and that the SDK is configured with the two things a finance app must never
   turn on — autocapture and session recording. It reads the real modules; the
   allow-list is the thing under test. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ANALYTICS_KEY, EVENTS, analyticsOn, bucket, isEvent, sanitise,
} from '../src/logic/analytics.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('an event that is not on the list never leaves', () => {
  for (const name of EVENTS) assert.ok(sanitise(name, {}), name);
  assert.equal(sanitise('transaction_added_with_amount', { count: 1 }), null);
  assert.equal(sanitise('Screen_Viewed', {}), null);
  assert.equal(isEvent('screen_viewed'), true);
  assert.equal(isEvent('nope'), false);
});

test('a property that is not on the list is dropped, not trimmed', () => {
  const out = sanitise('screen_viewed', {
    screen: 'account',
    // The point of the test: a caller can pass these by mistake.
    amount: 1250,
    payee: 'Pret A Manger',
    category: 'Food & Dining',
    accountId: 'acct_monzo',
    currency: 'GBP',
    date: '2026-11-27',
  });
  assert.deepEqual(out?.properties, { screen: 'account' });
});

test('a string property is an identifier or it is nothing', () => {
  assert.equal(sanitise('screen_viewed', { screen: 'insightDetail' })?.properties.screen, 'insightDetail');
  // A name, an amount, a sentence and a note all fail the identifier rule.
  for (const v of ['Monzo Current', '£12.50', 'the money I sent to Sam', 'a'.repeat(40)]) {
    assert.equal(sanitise('screen_viewed', { screen: v })?.properties.screen, undefined, v);
  }
});

test('a count leaves only as a bucket', () => {
  assert.equal(bucket(0), '0');
  assert.equal(bucket(-4), '0');
  assert.equal(bucket(1), '1-9');
  assert.equal(bucket(9), '1-9');
  assert.equal(bucket(10), '10-99');
  assert.equal(bucket(999), '100-999');
  assert.equal(bucket(1000), '1000+');
  assert.equal(bucket(Number.NaN), '0');
  assert.equal(sanitise('import_completed', { count: 7 })?.properties.count, '1-9');
  // A number where the key is not `count` is not sent at all.
  assert.equal(sanitise('import_completed', { screen: 7 })?.properties.screen, undefined);
});

test('consent and a key are both required to send', () => {
  assert.equal(analyticsOn(false, 'phc_x'), false);
  assert.equal(analyticsOn(true, ''), false);
  assert.equal(analyticsOn(true, '   '), false);
  assert.equal(analyticsOn(true, 'phc_x'), true);
});

test('the SDK is configured so nothing is watched and nothing is recorded', () => {
  const web = read('src/ui/analytics.ts');
  const native = read('src/ui/analytics.native.ts');
  // Web: no autocapture, no pageviews, no recording, no person profiles.
  assert.match(web, /autocapture: false/);
  assert.match(web, /capture_pageview: false/);
  assert.match(web, /disable_session_recording: true/);
  assert.match(web, /person_profiles: 'identified_only'/);
  // Errors are reported through our own gated call, not the SDK's autocapture:
  // the SDK would send them even with the crash switch off.
  assert.match(web, /capture_exceptions: false/, 'the SDK does not report behind our back');
  assert.match(web, /window\.addEventListener\('error'/, 'our own uncaught-error hook');
  assert.match(web, /unhandledrejection/, 'and unhandled rejections');
  // Device: replay off explicitly, crash autocapture on.
  assert.match(native, /enableSessionReplay: false/);
  assert.match(native, /errorTracking: \{ autocapture: false \}/, 'reported through our own handler');
  assert.match(native, /ErrorUtils/, 'which chains the platform handler');
  // Both run every event through the allow-list before it reaches the SDK.
  for (const src of [web, native]) assert.match(src, /sanitise\(name, props\)/);
});

test('consent starts on, and the switch is an opt-out', () => {
  const app = read('src/state/AppState.tsx');
  assert.match(app, /analytics: readBool\(kv, K\.analytics, true\)/, 'on by default');
  assert.match(app, /setConsent\(on\)/, 'the switch reaches the SDK');
  assert.match(app, /setAnalyticsConsent/, 'and it is exposed to the screen');
  const screen = read('src/screens/SettingsScreen.tsx');
  assert.match(screen, /setAnalyticsConsent\(v\)/, 'the row calls it');
  assert.ok(ANALYTICS_KEY);
});

test('a render throw is reported, because React swallows it', () => {
  const boundary = read('src/ui/ErrorBoundary.tsx');
  assert.match(boundary, /captureException\(error, 'render'\)/);
});
