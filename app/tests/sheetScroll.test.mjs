/* A sheet's form must be scrollable, which means no `Pressable` may wrap it.

   `Sheet` (ui/forms.tsx) used to put the whole surface inside a `Pressable` (the
   backdrop, plus a second one whose only job was `stopPropagation`). On Android a
   `Pressable` ancestor captures the touch, so the `ScrollView` inside it does not
   scroll: the form sits still while the finger drags, and only a few gestures get
   through — reported as "it wasn't scrolling, but after several attempts it
   worked". The browser path never shows it, because react-native-web dispatches
   DOM events instead of using the native responder.

   There is one shell now. The add sheet used to carry its own copy, which is how
   it missed the keyboard handling; it renders `Sheet` with a `header` instead, so
   the structural rules below are asserted once, on the one place they apply.

   The fix is structural: the backdrop is a sibling of the sheet, drawn behind
   it, so the sheet is not inside a touchable at all and its `ScrollView` owns its
   gestures. These tests read the source, because the fault only exists on a
   device. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url).pathname, 'utf8');
const forms = read('../src/ui/forms.tsx');
const addSheet = read('../src/screens/AddSheet.tsx');

test(`the sheet's form is not wrapped in a Pressable`, () => {
  assert.doesNotMatch(
    forms,
    /<Pressable style=\{s\.sheetInner\}/,
    'a Pressable round the sheet body stops its ScrollView scrolling on Android',
  );
});

test('the backdrop is a sibling, not a layout parent', () => {
  assert.match(forms, /scrim: \{ position: 'absolute'/, 'the backdrop must be out of the sheet\'s layout');
  assert.doesNotMatch(forms, /scrim: \{ flex: 1,/, 'a flex backdrop is an ancestor again');
  assert.match(forms, /<View style=\{s\.host\}[^>]*>/, 'the sheet is hosted beside the backdrop');
});

test('the add sheet renders the shared shell, not a second one', () => {
  assert.match(addSheet, /<Sheet\b/, 'it must render the shared Sheet');
  assert.doesNotMatch(addSheet, /scrim: \{ position: 'absolute'/, 'a second backdrop is a second shell');
  assert.doesNotMatch(addSheet, /<Modal/, 'a second modal is a second shell');
});
