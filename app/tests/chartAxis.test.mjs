import test from 'node:test';
import assert from 'node:assert/strict';
import { axisScale } from '../src/logic/chartAxis.ts';

test('a range that crosses zero is drawn symmetrically, so zero is a real reference', () => {
  const ax = axisScale(-1000, 3000, 150);
  assert.equal(ax.lo, -3000);
  assert.equal(ax.hi, 3000);
  assert.deepEqual(ax.ticks, [3000, 1500, 0, -1500, -3000]);
  // the zero line sits half way down the plot
  assert.ok(Math.abs(ax.yOf(0) - (ax.yOf(3000) + ax.yOf(-3000)) / 2) < 0.001);
});

test('every tick is inside the drawing, and so is its label', () => {
  const height = 150;
  const ax = axisScale(-1000, 3000, height);
  for (const t of ax.ticks) {
    const y = ax.yOf(t);
    assert.ok(y >= 0 && y <= height, `tick ${t} at ${y}`);
    const top = ax.labelTop(t);
    assert.ok(top >= 0 && top + 13 <= height, `label ${t} spans ${top}..${top + 13}`);
  }
});

test('the label is centred on its own gridline', () => {
  const ax = axisScale(-1000, 3000, 150);
  for (const t of ax.ticks) {
    assert.ok(Math.abs(ax.labelTop(t) + 6.5 - ax.yOf(t)) <= 0.001);
  }
});

test('a one-sided range keeps its own bounds and three ticks', () => {
  const ax = axisScale(0, 900, 130);
  assert.equal(ax.lo, 0);
  assert.equal(ax.hi, 900);
  assert.deepEqual(ax.ticks, [900, 450, 0]);
  assert.ok(ax.yOf(900) < ax.yOf(0));
});

test('a flat series does not divide by zero', () => {
  const ax = axisScale(0, 0, 150);
  for (const t of ax.ticks) assert.ok(Number.isFinite(ax.yOf(t)));
  for (const t of ax.ticks) assert.ok(Number.isFinite(ax.labelTop(t)));
});

test('no bounds put a tick or a label outside the drawing', () => {
  const height = 130;
  const pairs = [
    [-5, 5], [-1, 4000], [-9000, 1], [0, 1], [-0.01, 0.02], [12, 12], [-400, -100],
  ];
  for (const [min, max] of pairs) {
    const ax = axisScale(min, max, height);
    for (const t of ax.ticks) {
      assert.ok(ax.yOf(t) >= 0 && ax.yOf(t) <= height, `${min}..${max}: yOf(${t})=${ax.yOf(t)}`);
      const top = ax.labelTop(t);
      assert.ok(top >= 0 && top + 13 <= height, `${min}..${max}: label(${t}) spans ${top}`);
    }
  }
});

test('the outer ticks are the outer bounds, so the plot is filled', () => {
  const height = 150;
  const ax = axisScale(-1000, 3000, height);
  assert.equal(ax.yOf(ax.ticks[0]), 8);
  assert.equal(ax.yOf(ax.ticks[ax.ticks.length - 1]), ax.yOf(ax.lo));
  // the floor keeps a little air above the drawing's edge
  const floor = ax.yOf(ax.lo);
  assert.ok(floor > height - 16 && floor < height, `floor ${floor}`);
});
