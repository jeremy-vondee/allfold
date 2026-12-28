/* Allfold — crash reports are a switch of their own.

   "Anonymous usage" answers "which screens were seen"; "Anonymous crash
   reports" answers "what broke". They are different questions, and a user who
   wants one without the other must be able to say so: the crash switch alone
   keeps a report flowing while no usage event leaves, and turning it off stops
   the boundary and the global handlers without touching events.

   Both transports therefore gate in this app's code, not in the SDK's opt-out:
   the SDK's own exception autocapture is off, because it would send a crash
   with the crash switch turned off. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('crash reports are on by default and have their own setter', () => {
  const app = read('src/state/AppState.tsx');
  assert.match(app, /crashReports: readBool\(kv, K\.crashReports, true\)/, 'on by default');
  assert.match(app, /crashReports: 'allfold\.crashReports'/, 'its own storage key');
  assert.match(app, /setCrashConsent: \(on: boolean\) =>/, 'exposed to the screen');
  assert.match(app, /initAnalytics\(settings\.analytics, settings\.crashReports\)/, 'both switches reach the transport');
});

test('the settings screen offers the switch and a way to test it', () => {
  const screen = read('src/screens/SettingsScreen.tsx');
  assert.match(screen, /setCrashConsent\(v\)/, 'the row calls it');
  assert.match(screen, /t\('settings\.crashTitle'\)/);
  assert.match(screen, /t\('settings\.testReport'\)/, 'a test row exists');
  assert.match(screen, /captureException\(new Error\('allfold test crash report'\), 'test'\)/);
  assert.match(screen, /settings\.testReportOff/, 'and says why nothing was sent when the switch is off');
});

test('each switch gates its own stream in both transports', () => {
  for (const file of ['src/ui/analytics.ts', 'src/ui/analytics.native.ts']) {
    const src = read(file);
    assert.match(src, /let usageOn/, `${file}: usage flag`);
    assert.match(src, /let crashOn/, `${file}: crash flag`);
    assert.match(src, /if \(!safe \|\| !.*usageOn\) return;/, `${file}: an event needs usage consent`);
    assert.match(src, /if \(!crashOn\) return;|if \(!started \|\| !crashOn\) return;/, `${file}: a crash needs crash consent`);
    assert.match(src, /export function setCrashConsent/, `${file}: the crash switch`);
  }
});

test('every string the switch needs exists in every language', () => {
  const i18n = read('src/logic/i18n.ts');
  const langs = i18n.match(/^const (en|fr|es|de|it|pt|nl|ja)[: ]/gm) ?? [];
  const keys = ['settings.crashTitle', 'settings.crashSub', 'settings.testReport', 'settings.testReportSub', 'settings.testReportSent', 'settings.testReportOff'];
  for (const key of keys) {
    const hits = (i18n.match(new RegExp(`'${key.replace(/\./g, '\\.')}':`, 'g')) ?? []).length;
    assert.equal(hits, langs.length, `${key} in every catalogue (${langs.length})`);
  }
});
