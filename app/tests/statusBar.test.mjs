/* The phone's status bar is drawn *over* the app, and the app must clear it.

   Android runs edge to edge, so the window extends behind the status bar: the
   clock, the battery and every app's notification icons are painted on top of
   whatever the app draws in the first ~24–40px. The app bar's top gap was a
   constant (`paddingTop: Platform.OS === 'web' ? 10 : 22`), which is only right
   on the phone it was tuned on. On a device with a taller bar, or one with a
   camera cut-out beside it, those icons landed on the title — reported as "social
   media icons on top of the top bar", and invisible to the person who had no
   such notifications, which is why it survived so long.

   The same build left the icons' *colour* to `userInterfaceStyle`, which is fixed
   at build time: white icons are invisible on the light theme and, on the dark
   one, look like part of the app bar. `ThemeProvider` sets it from the resolved
   theme instead.

   A source scan is the right shape here, as in `insightPager.test.mjs` and
   `a11y.test.mjs`: `node --test` runs without a renderer, and both invariants are
   structural — reintroducing a constant top padding, or dropping the theme-driven
   `barStyle`, is the regression. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(join(here, '..', 'src', ...parts), 'utf8');

const shell = read('ui', 'shell.tsx');
const onboarding = read('screens', 'OnboardingScreen.tsx');
const theme = read('ui', 'ThemeProvider.tsx');

test('the app bar starts below the device status bar, not at a guessed height', () => {
  assert.match(
    shell,
    /const top = useSafeAreaInsets\(\)\.top;/,
    'AppBar must read the device top inset',
  );
  assert.match(
    shell,
    /paddingTop: top \+/,
    "the bar's top padding must be built from the inset, not a constant",
  );
  // The style block itself must not carry one, or it would win by being merged
  // first and the measured value would only add to it.
  const appbarStyle = shell.match(/appbar: \{([^}]*)\}/);
  assert.ok(appbarStyle, 'the appbar style block must exist');
  assert.doesNotMatch(
    appbarStyle[1],
    /paddingTop:/,
    'the appbar style must not set paddingTop — it is the device inset plus air, at render',
  );
});

test('the welcome page clears the status bar too', () => {
  const page = onboarding.match(/function Page\(\{ children \}[^)]*\)[^{]*\{([\s\S]*?)\n\}/);
  assert.ok(page, 'the onboarding Page wrapper must exist');
  assert.match(page[1], /useSafeAreaInsets\(\)\.top/, 'Page must read the top inset');
  assert.match(page[1], /paddingTop: top/, 'Page must apply the top inset');
});

test('the status bar icons follow the app theme, in both directions', () => {
  assert.match(
    theme,
    /<StatusBar barStyle=\{resolved === 'dark' \? 'light-content' : 'dark-content'\} \/>/,
    'ThemeProvider must set the status bar icon colour from the resolved theme',
  );
});
