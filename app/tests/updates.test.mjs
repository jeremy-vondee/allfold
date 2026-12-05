/* Allfold — over-the-air update configuration tests.

   A fix that is only JavaScript should reach the phone without spending one of
   the 15 builds the free plan allows, and the whole mechanism rests on four
   config values agreeing. Get one wrong and nothing errors: the app simply never
   asks for an update, which reads as "the fix did not arrive" and sends the next
   session hunting for a bug in the fix.

   The one that bites hardest is `runtimeVersion`. Under the `appVersion` policy
   an update only applies to an APK built from the same `version`, so a JS-only
   change that bumps `version` silently cuts every installed copy off the update
   stream. These tests pin the values and the pairing.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(here, '..', p), 'utf8'));

const app = read('app.json').expo;
const eas = read('eas.json');
const pkg = read('package.json');

test('the update client is a dependency', () => {
  assert.ok(pkg.dependencies['expo-updates'], 'expo-updates must be installed, or no update can ever land');
});

test('the update URL is the project\'s own', () => {
  const projectId = app.extra?.eas?.projectId;
  assert.match(projectId ?? '', /^[0-9a-f-]{36}$/i, 'app.json needs extra.eas.projectId');
  assert.equal(app.updates?.url, `https://u.expo.dev/${projectId}`, 'updates.url must point at this project');
});

test('runtimeVersion follows the app version, and that is the pairing to respect', () => {
  assert.equal(app.runtimeVersion?.policy, 'appVersion');
  // Not a style check: it is why a JS-only change must not bump `version`.
  assert.match(app.version, /^\d+\.\d+\.\d+$/, 'version drives the runtime version');
});

test('an update is fetched on launch, without delaying the first paint', () => {
  assert.equal(app.updates?.checkAutomatically, 'ON_LOAD');
  assert.equal(app.updates?.fallbackToCacheTimeout, 0);
});

test('every build profile carries a channel', () => {
  for (const [name, profile] of Object.entries(eas.build)) {
    assert.ok(profile.channel, `the "${name}" profile needs a channel, or nothing published can reach it`);
  }
  assert.equal(eas.build.preview.channel, 'preview');
});

test('the publish command targets the preview channel', () => {
  const cmd = pkg.scripts.update ?? '';
  assert.match(cmd, /eas\S* update/);
  assert.match(cmd, /--branch preview/, 'npm run update must publish to the branch the preview APK follows');
});

test('a wipe and a reset say they happened', () => {
  // Both leave a screen that looks much like the one before, so each raises a
  // toast. The label comes from the row, so it cannot drift from the action.
  const settings = readFileSync(join(here, '..', 'src', 'screens', 'AccountBackupScreen.tsx'), 'utf8');
  const rows = readFileSync(join(here, '..', 'src', 'ui', 'settingsRows.tsx'), 'utf8');
  for (const [titleKey, doneKey] of [
    ['account.clear', 'account.cleared'],
    ['account.reset', 'account.restored'],
  ]) {
    const start = settings.indexOf(`title={t('${titleKey}')}`);
    assert.ok(start > 0, `${titleKey} row is missing`);
    const row = settings.slice(start, start + 700);
    assert.match(row, new RegExp(`done=\\{t\\('${doneKey}'\\)\\}`), `${titleKey} needs its confirmation word`);
  }
  assert.match(rows, /if \(ok\) showToast\(done\)/, 'the confirmation is raised only when the action worked');
});
