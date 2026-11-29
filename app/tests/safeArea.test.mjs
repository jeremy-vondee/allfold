/* The tab bar must clear the device's own bottom furniture.

   A phone draws over the app along the bottom edge: the iOS home indicator, the
   Android gesture pill, the Android three-button navigation bar. The bar is the
   last thing on screen, so if it does not add that inset its labels sit
   underneath the buttons — the bar is present, tappable at the top only, and
   looks fine in the browser, where the inset is zero.

   Two figures have to move together, and both were hard-coded before: the bar's
   height and the floating button's `bottom`. The button is positioned inside the
   bar's box, so it rises by the same inset or it sinks into the bar's new
   padding. These tests scan the source because the fault is arithmetic against a
   runtime value no renderer here supplies — the web build measures zero. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url).pathname, 'utf8');

const shell = read('../src/ui/shell.tsx');
const app = read('../App.tsx');

test('the tab bar adds the device bottom inset to its height', () => {
  assert.match(shell, /useSafeAreaInsets\(\)\.bottom/, 'the bar must read the inset');
  assert.match(shell, /height:\s*metric\.tabbar \+ bottom/, 'the bar must grow by it');
  assert.match(shell, /paddingBottom:\s*bottom/, 'the inset must sit under the tabs');
});

test('the floating add button rises with the inset', () => {
  assert.match(
    shell,
    /bottom:\s*metric\.tabbar \+ bottom \+ 12/,
    'the button is positioned inside the bar, so it must add the same inset',
  );
});

test('the tab bar keeps its own height, so the inset never eats the tabs', () => {
  const tabbar = shell.slice(shell.indexOf('tabbar: {'), shell.indexOf('tabRow:'));
  assert.doesNotMatch(tabbar, /height:/, 'a fixed height here would be overridden, not added to');
  assert.doesNotMatch(tabbar, /paddingBottom:/, 'the inset belongs on the row, not the box');
});

test('the inset provider wraps the app, above every consumer', () => {
  assert.match(app, /SafeAreaProvider/);
  const provider = app.indexOf('<SafeAreaProvider>');
  assert.ok(provider > 0, 'SafeAreaProvider must be rendered');
  assert.ok(
    provider < app.indexOf('<SecurityProvider>'),
    'the lock screen is drawn before any other provider, so it needs the insets too',
  );
});

/* Onboarding is a full-screen wall with no tab bar, so it needs the same
   treatment of its own: the CTA is pinned to the bottom edge and would otherwise
   sit under the home indicator / gesture pill. Same fault, same fix — read the
   inset and add it to the footer's own padding, from one constant so the two
   figures cannot drift. */

const onboarding = read('../src/screens/OnboardingScreen.tsx');

test('the onboarding CTA rises with the device bottom inset', () => {
  assert.match(onboarding, /useSafeAreaInsets\(\)\.bottom/, 'the footer must read the inset');
  assert.match(
    onboarding,
    /paddingBottom:\s*FOOTER_PAD \+ bottom/,
    'the inset must be added to the footer padding, not replace it',
  );
  assert.match(
    onboarding,
    /paddingBottom:\s*FOOTER_PAD,/,
    'the style must use the same constant, so the base pad is written once',
  );
});
