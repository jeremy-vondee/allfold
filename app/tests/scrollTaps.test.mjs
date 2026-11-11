/* Every scroll surface must keep its taps.

   react-native-web's ScrollView swallows the first tap that lands on it after a
   text field has focus: that tap only blurs the field, and the button or row
   underneath never hears it — so a control reads as needing two taps. The fix is
   `keyboardShouldPersistTaps="handled"`, which lets the tap through. This scans
   the source so a new ScrollView cannot quietly reintroduce the bug.

   `PullToRefresh` owns its own ScrollView and is checked here too, so its callers
   inherit the guarantee. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src');

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') || e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );

test('every ScrollView keeps its taps (keyboardShouldPersistTaps)', () => {
  const offenders = [];
  for (const file of files(src)) {
    const text = readFileSync(file, 'utf8');
    // Each opening `<ScrollView` tag, up to its closing `>`, is one instance.
    const tags = text.match(/<ScrollView\b[^>]*>/gs) ?? [];
    for (const tag of tags) {
      if (!/keyboardShouldPersistTaps/.test(tag)) {
        offenders.push(`${file.replace(src, 'src')}: ${tag.split('\n')[0].trim()}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `ScrollViews missing keyboardShouldPersistTaps:\n${offenders.join('\n')}`);
});

test('PullToRefresh defaults keyboardShouldPersistTaps so its callers inherit it', () => {
  const text = readFileSync(join(src, 'ui', 'PullToRefresh.tsx'), 'utf8');
  assert.match(text, /keyboardShouldPersistTaps\s*=\s*['"]handled['"]/, 'the wrapper sets the default');
});
