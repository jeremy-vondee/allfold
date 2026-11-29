/* The keyboard must not sit on top of the field being typed into.

   Every editor is a bottom sheet anchored to the bottom edge, which is exactly
   where the keyboard opens, so the sheet has to lift by the keyboard's height.
   The arithmetic is pure and lives in `logic/keyboard.ts`; the web path is the
   only one that needs it (a soft keyboard shrinks `visualViewport` but not
   `innerHeight`), and native uses `KeyboardAvoidingView`.

   These tests cover the arithmetic and pin the wiring, because the fault is a
   layout fact no unit test can render: the browser here reports no keyboard. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { keyboardOverlap, scrollDelta } from '../src/logic/keyboard.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url).pathname, 'utf8');

test('no keyboard: the visual viewport is the whole window', () => {
  assert.equal(keyboardOverlap(900, 900, 0), 0);
});

test('a keyboard shrinks the visual viewport, and that is the overlap', () => {
  assert.equal(keyboardOverlap(900, 600, 0), 300);
});

test('a panned visual viewport only covers what is left below it', () => {
  // The visible band is 40..640, so 900 - 640 = 260 is hidden.
  assert.equal(keyboardOverlap(900, 600, 40), 260);
});

test('a viewport offset past the bottom is not a negative overlap', () => {
  assert.equal(keyboardOverlap(900, 600, 400), 0);
  assert.equal(keyboardOverlap(900, 900, -10), 0);
});

test('a missing or nonsense measurement reports nothing, never a guess', () => {
  assert.equal(keyboardOverlap(Number.NaN, 600, 0), 0);
  assert.equal(keyboardOverlap(900, Number.NaN, 0), 0);
  assert.equal(keyboardOverlap(900, 600, Number.NaN), 300);
});

const app = read('../App.tsx');
const forms = read('../src/ui/forms.tsx');
const addSheet = read('../src/screens/AddSheet.tsx');
const text = read('../src/ui/Text.tsx');

test('a field already clear of the keyboard is not scrolled', () => {
  assert.equal(scrollDelta(500, 600), 0);
});

test('a field under the keyboard is scrolled clear, with a little air', () => {
  assert.equal(scrollDelta(690, 600), 106);
  assert.equal(scrollDelta(690, 600, 0), 90);
});

test('a nonsense measurement scrolls nothing', () => {
  assert.equal(scrollDelta(Number.NaN, 600), 0);
  assert.equal(scrollDelta(690, Number.NaN), 0);
});

test('the shared sheet lifts by the keyboard on both paths', () => {
  assert.match(forms, /KeyboardAvoidingView/, 'native needs the platform view');
  assert.match(forms, /Platform\.OS === 'ios' \? 'padding'/, 'iOS pads, Android resizes');
  assert.match(forms, /paddingBottom:\s*SHEET_PAD \+ keyboard/, 'the web path adds the measured height');
});

test('the reveal is installed once, above every screen', () => {
  assert.match(app, /useRevealFocusedField\(\)/, 'App must install the reveal, not one screen');
});

test('the add sheet shares that chrome instead of keeping its own modal', () => {
  assert.match(addSheet, /import \{[^}]*\bSheet\b[^}]*\} from '\.\.\/ui\/forms'/, 'it must use the shared Sheet');
  assert.doesNotMatch(addSheet, /<Modal/, 'a second modal would not get the keyboard handling');
});

test('no focus ring is drawn on a text field', () => {
  assert.match(text, /outlineStyle: 'none'/, 'the browser ring stays off');
  assert.doesNotMatch(text, /focusRing|outlineWidth/, 'and nothing is drawn in its place');
});
