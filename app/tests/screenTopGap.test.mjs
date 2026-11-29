/* A screen whose first block is a bare `Card` must supply its own top gap.

   `Hero` (marginTop 16) and `SectionHead` (marginTop 22) bring their own space
   below the app bar, so a screen that opens with either is spaced by the
   component. `Card` has no margin — it is a block meant to be stacked under a
   heading — so a screen that opens with one sits flush against the bar and the
   first line of the card reads as part of the title. That is not a subtle
   difference at the top of a screen: it is the first thing a user sees.

   Three screens had it at once (account, currency ledger, holding), which is
   what this test exists to stop: the fix is a `paddingTop` on the screen's
   scroll content, matching the screens that already had one. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../src/screens/', import.meta.url).pathname;
const files = readdirSync(DIR).filter((f) => f.endsWith('.tsx'));

/** The style body for `key: { ... }` in a StyleSheet, or null. */
function styleBody(source, key) {
  const at = source.search(new RegExp(`\\n  ${key}: \\{`));
  if (at < 0) return null;
  const end = source.indexOf('},', at);
  return source.slice(at, end < 0 ? undefined : end);
}

/** Every `contentContainerStyle={s.X}>` in a file, with the first JSX child
    tag that follows it. */
function firstChildren(source) {
  const out = [];
  const re = /contentContainerStyle=\{s\.(\w+)\}[^>]*>\s*<(\w+)/g;
  let m;
  while ((m = re.exec(source))) out.push({ style: m[1], tag: m[2] });
  return out;
}

test('a screen that opens with a Card gives it a top gap', () => {
  const offenders = [];
  for (const file of files) {
    const source = readFileSync(DIR + file, 'utf8');
    for (const { style, tag } of firstChildren(source)) {
      if (tag !== 'Card') continue;
      const body = styleBody(source, style);
      if (!body || !/paddingTop:/.test(body)) offenders.push(`${file} (${style})`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'these screens open with a Card and no top padding, so the card sits flush under the app bar',
  );
});

test('the scan actually reads the screens it claims to', () => {
  // A regex that silently matches nothing would pass the test above for ever.
  const scanned = files.filter((f) => firstChildren(readFileSync(DIR + f, 'utf8')).length > 0);
  assert.ok(scanned.length >= 12, `expected to scan the tab and pushed screens, saw ${scanned.length}`);
});
