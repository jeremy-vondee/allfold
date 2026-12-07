/* The keyboard must not sit on top of the field being typed into.

   Every editor is a bottom sheet anchored to the bottom edge, which is exactly
   where the keyboard opens, so the sheet has to lift by the keyboard's height.
   The arithmetic is pure and lives in `logic/keyboard.ts`. The two platforms
   report the keyboard differently — a device says how tall it is, the web only
   shrinks `visualViewport` — so each has its own rule, and both are tested
   here.

   These tests cover the arithmetic and pin the wiring, because the fault is a
   layout fact no unit test can render: the browser here reports no keyboard. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { keyboardOverlap, nativeOverlap, scrollDelta } from '../src/logic/keyboard.ts';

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

test('a device pads by the keyboard unless the window already made room', () => {
  // No resize (iOS, or an Android window that does not shrink): the full height.
  assert.equal(nativeOverlap(300, 800, 800), 300);
  // adjustResize: the container gave up exactly the keyboard's height already.
  assert.equal(nativeOverlap(300, 800, 500), 0);
  // Partly resized: only the part still hidden is padded.
  assert.equal(nativeOverlap(300, 800, 700), 200);
});

test('a container that did not shrink at all is padded in full', () => {
  // Taller than the baseline (a keyboard hidden before the layout settled) is
  // still "nothing given up", so the whole keyboard height is padded.
  assert.equal(nativeOverlap(300, 800, 900), 300);
});

test('no keyboard, or a nonsense measurement, pads nothing', () => {
  assert.equal(nativeOverlap(0, 800, 800), 0);
  assert.equal(nativeOverlap(Number.NaN, 800, 800), 0);
  assert.equal(nativeOverlap(-40, 800, 800), 0);
  assert.equal(nativeOverlap(300, Number.NaN, 800), 300);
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
  assert.match(forms, /onLayout=\{[^}]*setHostHeight/, 'the host must report its height');
  assert.match(forms, /useKeyboardOverlap\(hostHeight\)/, 'and the height is what the hook needs');
  // Inside a `Modal` on Android `KeyboardAvoidingView` does not see the resize,
  // so it covered only some of the cases; the measured number covers them all.
  assert.doesNotMatch(forms, /<KeyboardAvoidingView/, 'one mechanism, not two');
});

test('the whole card sits above the keyboard, not just its contents', () => {
  // Padding from the inside leaves the card running on under the keyboard, and
  // its 86% cap is taller than the space left — which hides the Save row at the
  // foot of the form, the one thing the user opened the keyboard to reach.
  assert.match(forms, /marginBottom:\s*keyboard/, 'the card is lifted, not padded');
  assert.match(forms, /maxHeight:\s*liftedHeight/, 'and its height is capped to what is left');
  assert.match(forms, /hostHeight - keyboard - 8/, 'the cap is measured against the host, not the screen');
  // A constant, plus the device's bottom inset: the last control in a sheet
  // must clear the system navigation bar, which is the same figure the tab bar
  // already adds. Nothing else may join it.
  assert.match(forms, /paddingBottom:\s*SHEET_PAD \+ inset\.bottom,/, 'the inside padding is constant, plus the nav bar');
});

test('the reveal is installed once, above every screen', () => {
  assert.match(app, /useRevealFocusedField\(\)/, 'App must install the reveal, not one screen');
});

test('the add sheet shares that chrome instead of keeping its own modal', () => {
  assert.match(addSheet, /import \{[^}]*\bSheet\b[^}]*\} from '\.\.\/ui\/forms'/, 'it must use the shared Sheet');
  assert.doesNotMatch(addSheet, /<Modal/, 'a second modal would not get the keyboard handling');
});

/* The product owner asked for the ring gone, because a box around the field
   just tapped reads as noise on a phone. That is a statement about *taps*: with
   no ring at all, a keyboard user on the web build cannot see which field they
   are in (WCAG 2.4.7). So the ring is gated on the last input device rather than
   removed — set by a key press, cleared by a pointer press. */
test('no focus ring for a tap, and one for a keyboard', () => {
  assert.doesNotMatch(text, /outlineStyle:/,
    'the wrapper must not kill the ring inline, or the stylesheet can never apply');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /html\[data-kbd\][^{]*\{[^}]*outline: 2px solid/,
    'the ring only applies while the last input was a keyboard');
  assert.match(html, /pointerdown/, 'a pointer press clears the gate, so a tap draws nothing');
});

/* A panel that opens below its field has to be brought into view: the date
   wheels open under the Date row, and at the foot of a long form that put them
   past the bottom of the sheet — the user saw the top edge of a box. The field
   is a button, so the focus-reveal never fires for it. */
const kbSrc = readFileSync(new URL('../src/ui/keyboard.ts', import.meta.url), 'utf8');
const formsSrc = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');

test('an opened panel is revealed, on both platforms', () => {
  assert.match(kbSrc, /export function revealElement/, 'the web half is one function');
  assert.match(formsSrc, /const SheetScroll = React\.createContext/, 'a sheet exposes its scroller');
  assert.match(formsSrc, /<SheetScroll\.Provider value=\{reveal\}/, 'and provides it to the form');
  assert.match(formsSrc, /if \(reveal\) reveal\(panelRef\.current\)/, 'the date panel asks for the reveal when it opens');
  assert.match(formsSrc, /measure\?\.\(\(_x, _y, _w, height/, 'the device path measures rather than guessing');
});
