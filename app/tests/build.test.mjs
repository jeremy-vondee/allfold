/* Which copy is running.

   "It looks the same" has been an old bundle more than once: a home-screen
   shortcut keeps its cached copy, and an APK only replaces the installed one when
   the new file is opened. The version on Settings › THIS BUILD is the one fact
   that settles it, so it must be read from `app.json` rather than retyped. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const build = readFileSync(new URL('../src/data/build.ts', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../src/screens/SettingsScreen.tsx', import.meta.url), 'utf8');
const catalogue = readFileSync(new URL('../src/logic/i18n.ts', import.meta.url), 'utf8');

test('the version has one source, and Settings shows it', () => {
  assert.match(appJson.expo.version, /^\d+\.\d+\.\d+$/, 'app.json carries a semver');
  assert.match(build, /appJson\.expo\.version/, 'the constant reads app.json, not a copy of the number');
  assert.doesNotMatch(build, /'\d+\.\d+\.\d+'/, 'no second copy of the version to drift');
  // The heading is translated now, so the test pins the key rather than the
  // English words — the place to look must survive a language change.
  assert.match(settings, /<SectionHead title=\{t\('update\.section'\)\} \/>/, 'there is a place to look');
  assert.match(catalogue, /'update\.section': 'THIS BUILD'/, 'and the English catalogue still names it');
  assert.match(settings, /action=\{APP_VERSION\}/, 'and it shows the version');
  assert.match(settings, /runningUpdateDetail/, 'and says which update is running');
});
