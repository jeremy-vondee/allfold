/* A screen the user returns to must keep its scroll position.

   The bug this pins: `Root` rendered the screen below a pushed screen with
   `{pushed ?? (tabs)}`, so the screen underneath was *unmounted*. Coming back
   rebuilt its DOM from scratch, and a list the user had scrolled down dropped
   back to the top — from a goal, an account, a wallet alike.

   The fix keeps every screen on the stack mounted and hides the ones beneath the
   top (`display: 'none'`, which leaves a scroll container's `scrollTop` intact —
   measured in Chromium). So the guard here is a source scan: `Root` must build
   one layer per screen and hide the lower ones, and must not go back to dropping
   the screen below.

   A source scan is the right shape because the repo has no renderer in its tests
   (they are `node --test` over the pure logic), and the invariant is structural:
   a future edit that reintroduces a conditional unmount is the regression. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = readFileSync(join(here, '..', 'src', 'ui', 'Root.tsx'), 'utf8');

test('Root keeps every screen on the stack mounted, hiding the ones below', () => {
  // One layer per screen, the top one shown and the rest hidden — never dropped.
  assert.match(root, /\.map\(/, 'the stack is rendered as a list of layers');
  assert.match(
    root,
    /layerHidden:\s*\{\s*display:\s*'none'\s*\}/,
    'the screens below the top are hidden, not unmounted',
  );
});

test('Root does not unmount the screen below a pushed screen', () => {
  // The exact shape of the bug: the tab body rendered only when nothing is pushed.
  assert.doesNotMatch(
    root,
    /pushed\s*\?\?\s*\(/,
    'the tab body must not be dropped while a screen is pushed over it',
  );
});
