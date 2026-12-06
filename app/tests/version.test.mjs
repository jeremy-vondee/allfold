/* Allfold — one version number, in two files.

   `app.json` is what the app shows (Settings › THIS BUILD, read from
   `data/build.ts`) and what Expo stamps into the APK as `versionName`.
   `package.json` is what npm and the EAS CLI print beside the project name — and
   it said 0.2.0 while the APK was 0.2.1, so the build page and the app disagreed
   about which version was installed. Nothing read it, so nothing failed: a test
   is the only thing that notices two numbers drifting apart. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('package.json and app.json carry the same version', () => {
  assert.equal(read('../package.json').version, read('../app.json').expo.version);
});

test('the version is a plain major.minor.patch', () => {
  assert.match(read('../app.json').expo.version, /^\d+\.\d+\.\d+$/);
});

test('the Android version code only ever goes up', () => {
  const code = read('../app.json').expo.android.versionCode;
  assert.equal(typeof code, 'number');
  // Play refuses a re-used code, and an APK installs over another only when it
  // is higher, so a lower one is a build nobody can receive.
  assert.ok(code >= 12, `versionCode ${code} is below the last shipped one`);
});
