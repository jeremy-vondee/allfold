/* A sheet's form must be scrollable, which means no `Pressable` may wrap it.

   Both sheet shells — `Sheet` (ui/forms.tsx) and the add sheet's own — put the
   whole surface inside a `Pressable` (the backdrop, plus a second one whose only
   job was `stopPropagation`). On Android a `Pressable` ancestor captures the
   touch, so the `ScrollView` inside it does not scroll: the form sits still while
   the finger drags, and only a few gestures get through — reported as "it wasn't
   scrolling, but after several attempts it worked". The browser path never shows
   it, because react-native-web dispatches DOM events instead of using the native
   responder.

   The fix is structural: the backdrop is a sibling of the sheet, drawn behind
   it, so the sheet is not inside a touchable at all and its `ScrollView` owns its
   gestures. These tests read the source, because the fault only exists on a
   device. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url).pathname, 'utf8');
const SHEETS = {
  'ui/forms.tsx': read('../src/ui/forms.tsx'),
  'screens/AddSheet.tsx': read('../src/screens/AddSheet.tsx'),
};

for (const [file, src] of Object.entries(SHEETS)) {
  test(`${file}: the sheet's form is not wrapped in a Pressable`, () => {
    assert.doesNotMatch(
      src,
      /<Pressable style=\{s\.sheetInner\}/,
      'a Pressable round the sheet body stops its ScrollView scrolling on Android',
    );
  });

  test(`${file}: the backdrop is a sibling, not a layout parent`, () => {
    assert.match(src, /scrim: \{ position: 'absolute'/, 'the backdrop must be out of the sheet\'s layout');
    assert.doesNotMatch(src, /scrim: \{ flex: 1,/, 'a flex backdrop is an ancestor again');
    assert.match(src, /<View style=\{s\.host\}>/, 'the sheet is hosted beside the backdrop');
  });
}
