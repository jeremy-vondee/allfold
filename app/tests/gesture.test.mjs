import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* The sheet's drag has now been attempted three ways and only the third worked
   on a phone, so the mechanism is pinned rather than left to a comment:

   1. two `PanResponder`s — one on the header, one on the body `ScrollView`. A
      responder is negotiated with every view under the finger and with the
      scroller's own native scrolling; on the device neither one ever moved the
      sheet.
   2. pointer events on the whole surface. Never reached the handler on the
      device at all.
   3. `react-native-gesture-handler`'s `Gesture.Pan()` — driven by the native
      gesture system, which is what every production sheet uses.

   This reads the source because there is no renderer in this suite; it is the
   same kind of check the a11y test makes. */
test('the sheet drags by a gesture-handler pan, not by a responder or a pointer', () => {
  const src = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');
  const sheet = src.slice(src.indexOf('export function useSheetDrag'), src.indexOf('export function Sheet('));
  assert.match(sheet, /Gesture\.Pan\(\)/, 'a phone needs the native gesture system');
  assert.doesNotMatch(sheet, /PanResponder\.create/, 'a responder never moved the sheet');
  assert.doesNotMatch(sheet, /onPointerDown/, 'and neither did pointer events');
});

test('the date wheel is driven by the same gesture system', () => {
  const src = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');
  const wheel = src.slice(src.indexOf('function Wheel<T extends number>'), src.indexOf('export function IconPicker'));
  assert.match(wheel, /Gesture\.Pan\(\)/, 'the drum reads a pan');
  assert.match(wheel, /activeOffsetY/, 'and claims a vertical drag, leaving a horizontal one');
  assert.doesNotMatch(wheel, /onPointerDown/, 'pointer events never fired on the device');
  assert.doesNotMatch(wheel, /ScrollView/, 'and it is not a scroller any more');
});

test('a gesture inside the sheet has its own root view', () => {
  // On Android a `Modal` is a separate window: the app's root gesture view does
  // not reach into it, so a gesture there is never recognised.
  const src = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');
  const sheet = src.slice(src.indexOf('export function Sheet('), src.indexOf('export function Field('));
  assert.match(sheet, /<GestureHandlerRootView/, 'the modal needs its own root');
  assert.match(sheet, /<GestureDetector/, 'and the header is wrapped in the detector');
});
