/* The chart geometry: the curve, the draw-on length, and the runs a line is
   coloured by. Pure — the browser is not involved. */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { directionRuns, pathLength, placeSeries, smoothPath } from '../src/logic/chartPath.ts';

test('smoothPath starts at the first point and ends at the last', () => {
  const d = smoothPath([[0, 10], [50, 40], [100, 20]]);
  assert.match(d, /^M0,10 C/);
  assert.match(d, /100,20$/);
});

test('smoothPath is straight with no tension', () => {
  const d = smoothPath([[0, 0], [10, 10]], 0);
  // Two points with zero tension: both controls sit on the ends.
  assert.equal(d, 'M0,0 C0,0 10,10 10,10');
});

test('smoothPath of one point is a move, and of none is nothing', () => {
  assert.equal(smoothPath([[3, 4]]), 'M3,4');
  assert.equal(smoothPath([]), '');
});

test('pathLength adds the chords, rounded up', () => {
  // 3-4-5 twice = 10, plus the 4% the animation allows for the curve.
  assert.equal(pathLength([[0, 0], [3, 4], [6, 8]]), Math.ceil(10 * 1.04));
  assert.equal(pathLength([[0, 0]]), 0);
});

test('directionRuns splits a series where it turns', () => {
  assert.deepEqual(directionRuns([1, 2, 3, 2, 1]), [
    { from: 0, to: 2, up: true },
    { from: 2, to: 4, up: false },
  ]);
});

test('directionRuns keeps a flat step in the run before it', () => {
  assert.deepEqual(directionRuns([1, 2, 2, 3]), [{ from: 0, to: 3, up: true }]);
});

test('directionRuns reads a flat start as rising once it moves', () => {
  assert.deepEqual(directionRuns([5, 5, 7]), [{ from: 0, to: 2, up: true }]);
});

test('directionRuns of a series that never moves is one run, and of one value none', () => {
  assert.deepEqual(directionRuns([4, 4, 4]), [{ from: 0, to: 2, up: true }]);
  assert.deepEqual(directionRuns([4]), []);
  assert.deepEqual(directionRuns([]), []);
});

test('directionRuns covers every index exactly once, whatever the shape', () => {
  const shapes = [[1, 5, 2, 8, 0], [3, 3, 2, 2, 1], [0, 1, 0, 1, 0], [7, 6]];
  for (const values of shapes) {
    const runs = directionRuns(values);
    assert.equal(runs[0].from, 0);
    assert.equal(runs[runs.length - 1].to, values.length - 1);
    for (let i = 1; i < runs.length; i++) assert.equal(runs[i].from, runs[i - 1].to);
  }
});

test('placeSeries spreads the points across the width and inverts the value', () => {
  const pts = placeSeries([0, 10], { width: 100, height: 50, min: 0, max: 10, top: 10, bottom: 20, pad: 0 });
  assert.deepEqual(pts[0], [0, 30]);
  assert.deepEqual(pts[1], [100, 10]);
});

test('placeSeries puts a series that does not vary on the floor, not at zero height', () => {
  const pts = placeSeries([5, 5], { width: 100, height: 50, min: 5, max: 5, top: 10, bottom: 20, pad: 0 });
  assert.equal(pts[0][1], 30);
  assert.equal(pts[1][1], 30);
});
