import test from 'node:test';
import assert from 'node:assert/strict';

import { FLIP_COOLDOWN_MS, flipAllowed, FACE_DOWN_SAMPLES, FACE_DOWN_Z, faceDownSustained, isFaceDown } from '../src/logic/flip.ts';

test('face up is not face down, and neither is standing on its edge', () => {
  assert.equal(isFaceDown(1), false, 'lying on its back');
  assert.equal(isFaceDown(0.9), false);
  assert.equal(isFaceDown(0), false, 'on its edge');
  assert.equal(isFaceDown(0.2), false, 'a slight tilt while propped');
});

test('flat on its face is face down, and so is a steep lean past the line', () => {
  assert.equal(isFaceDown(FACE_DOWN_Z), true, 'the line itself counts');
  assert.equal(isFaceDown(-1), true, 'flat on a table');
  assert.equal(isFaceDown(-0.85), true);
  assert.equal(isFaceDown(-0.6), false, 'not quite flat enough');
});

test('a reading that is not a number is never face down', () => {
  // A sensor that has not reported yet must not hide anything.
  assert.equal(isFaceDown(Number.NaN), false);
  assert.equal(isFaceDown(Number.POSITIVE_INFINITY), false);
});

test('one reading is not a flip — it has to hold', () => {
  assert.equal(faceDownSustained([]), false);
  assert.equal(faceDownSustained([-1]), false, 'one spike is the phone being picked up');
  assert.equal(faceDownSustained([-1, -1]), false);
  assert.equal(faceDownSustained(Array(FACE_DOWN_SAMPLES).fill(-1)), true, 'three in a row is a flip');
});

test('a bounce in the middle of the readings means it was not held', () => {
  assert.equal(faceDownSustained([-1, -1, 0.4]), false, 'the phone moved');
  assert.equal(faceDownSustained([-1, 0.9, -1]), false);
});

test('only the latest readings count, so a flip after a shake still lands', () => {
  assert.equal(faceDownSustained([0.9, 0.9, 0.9, -1, -1, -1]), true);
  assert.equal(faceDownSustained([-1, -1, -1, 0.9, 0.9, 0.9]), false, 'it was turned back over');
});

test('a flip is obeyed at once and the opposite direction waits', () => {
  // The phone passes through both thresholds while it is being turned, and a
  // hand wobbles: without the wait the figures hid, showed and hid again inside
  // a second, which reads as the flip being broken rather than obeyed.
  assert.equal(flipAllowed(10_000, 0), true);
  assert.equal(flipAllowed(10_000, 9_900), false);
  assert.equal(flipAllowed(10_000 + FLIP_COOLDOWN_MS, 10_000), true);
});
