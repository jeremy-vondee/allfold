import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { claimsSheetDrag } from '../src/logic/gesture.ts';

test('a downward drag on an unscrolled body pulls the sheet', () => {
  assert.equal(claimsSheetDrag(40, 2, false), true);
  assert.equal(claimsSheetDrag(200, 0, false), true);
});

test('a tap is not a drag', () => {
  assert.equal(claimsSheetDrag(0, 0, false), false);
  assert.equal(claimsSheetDrag(4, 0, false), false, 'below the 6px claim line');
  assert.equal(claimsSheetDrag(6, 0, false), false, 'exactly at it is still a tap');
  assert.equal(claimsSheetDrag(7, 0, false), true);
});

test('an upward drag scrolls the form instead of moving the sheet', () => {
  assert.equal(claimsSheetDrag(-80, 0, false), false);
});

test('a sideways swipe is not a sheet drag', () => {
  assert.equal(claimsSheetDrag(30, 90, false), false, 'mostly horizontal');
  assert.equal(claimsSheetDrag(30, 31, false), false, 'a tie is left to the scroller');
  assert.equal(claimsSheetDrag(30, 29, false), true);
});

test('a body already scrolled away from its top keeps its drag', () => {
  // The regression this pins: gating the body on a scrolled form meant a
  // downward drag scrolled the form back up and the sheet never moved.
  assert.equal(claimsSheetDrag(200, 0, true), false);
  assert.equal(claimsSheetDrag(7, 0, true), false);
});

test('the header is never gated by the body scroll position', () => {
  // The header passes `false` however far the form is scrolled, which is what
  // keeps a scrolled sheet closable by its grab handle.
  assert.equal(claimsSheetDrag(200, 0, false), true);
});

test('a drag that began in a nested scroller is that scroller\'s, not the sheet\'s', () => {
  // The wheel's own offset cannot be used to tell these apart: a wheel resting
  // on its first row sits at zero, exactly like a form at its top. So the origin
  // is what decides, and a drag from inside a nested scroller never moves the
  // sheet — otherwise the wheel could not be turned down on a phone.
  assert.equal(claimsSheetDrag(40, 2, false, true), false);
  assert.equal(claimsSheetDrag(200, 0, false, true), false);
  assert.equal(claimsSheetDrag(40, 2, true, true), false);
  // The default keeps every existing caller exactly as it was.
  assert.equal(claimsSheetDrag(40, 2, false), true);
  assert.equal(claimsSheetDrag(40, 2, false, false), true);
});

test('the sheet drags by pointer events on a phone, not by a responder', () => {
  // Both responders were tried on the device — one on the header, one on the body
  // `ScrollView` — and no drag moved the sheet. A responder is negotiated with
  // every view under the finger and with the scroller's own native scrolling, so
  // which one owns the gesture is not knowable from here. Pointer events are a
  // separate stream, and are what the date wheel uses for the same reason.
  const src = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');
  const sheet = src.slice(src.indexOf('export function useSheetDrag'), src.indexOf('export function Sheet('));
  assert.match(sheet, /onPointerDown/, 'a phone reads the pointer');
  assert.match(sheet, /onPointerMove/, 'and follows it');
  assert.match(sheet, /onPointerUp/, 'and settles when it lifts');
  assert.doesNotMatch(sheet, /PanResponder\.create/, 'a responder lost the drag — do not go back to one');
});
