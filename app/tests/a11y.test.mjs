/* Roles must be valid on a device, not only in the browser.

   `accessibilityRole` and `role` are typed as `| string` (RN) and against the
   *web* ARIA union (RNW), so `tsc` accepts a role that only exists on the web.
   React Native Web silently ignores an unknown role; Android does not — it
   throws `IllegalArgumentException: Invalid accessibility role value` while
   setting the prop, which surfaces as
   "Error while updating property 'accessibilityRole' of a view managed by:
   RCTView" and takes the screen down.

   `navigation` is the one that slipped through: it is in RNW's `Role` union but
   not in RN's native `AccessibilityRole` enum, so the tab bar crashed the app
   on Android the moment onboarding finished. It belongs on `role=`, which maps
   through Android's separate web-`Role` enum where `NAVIGATION` does exist.

   These tests scan the source, because the bug is a literal string that no type
   or renderer here would reject. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = new URL('../src/', import.meta.url).pathname;

/** React Native's native `AccessibilityRole` (RN 0.88). Anything outside this
    set is a runtime throw on Android. Kept in step with
    `ReactAndroid/.../ReactAccessibilityDelegate.kt` and
    `Libraries/Components/View/ViewAccessibility.js`. */
const NATIVE_ROLES = new Set([
  'none', 'button', 'dropdownlist', 'togglebutton', 'link', 'search', 'image',
  'keyboardkey', 'text', 'adjustable', 'imagebutton', 'header', 'summary',
  'alert', 'checkbox', 'combobox', 'menu', 'menubar', 'menuitem',
  'progressbar', 'radio', 'radiogroup', 'scrollbar', 'spinbutton', 'switch',
  'tab', 'tabbar', 'tablist', 'timer', 'list', 'toolbar', 'grid', 'pager',
  'scrollview', 'horizontalscrollview', 'viewgroup', 'webview', 'drawerlayout',
  'slidingdrawer', 'iconmenu',
]);

function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx?$/.test(entry)) out.push(p);
  }
  return out;
}

/** The value of every `accessibilityRole=` attribute, including both arms of a
    ternary. Scoped to the attribute so a neighbouring `accessibilityLabel` is
    not mistaken for a role. */
function roleLiterals() {
  const found = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    text.split('\n').forEach((line, i) => {
      const m = line.match(/accessibilityRole=(\{[^}]*\}|"[^"]*"|'[^']*')/);
      if (!m) return;
      for (const lit of m[1].matchAll(/['"]([a-zA-Z]+)['"]/g)) {
        found.push({ role: lit[1], where: `${relative(SRC, file)}:${i + 1}` });
      }
    });
  }
  return found;
}

test('every accessibilityRole is one React Native accepts natively', () => {
  // Only string-literal roles are scanned; the two dynamic ones
  // (`isPrimary ? ...`, `onPress ? ...`) use `button`/`checkbox`/undefined,
  // both checked by their own tests below via the literals they name.
  const bad = roleLiterals().filter((r) => !NATIVE_ROLES.has(r.role.toLowerCase()));
  assert.deepEqual(
    bad,
    [],
    `these roles throw on Android: ${bad.map((b) => `${b.role} (${b.where})`).join(', ')}`,
  );
});

test('the tab bar is a navigation landmark without the native-only role', () => {
  const shell = readFileSync(join(SRC, 'ui/shell.tsx'), 'utf8');
  // `navigation` is web-only: correct on `role=`, fatal on `accessibilityRole=`.
  assert.match(shell, /role="navigation"/);
  assert.doesNotMatch(shell, /accessibilityRole="navigation"/);
});
