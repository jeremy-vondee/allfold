import test from 'node:test';
import assert from 'node:assert/strict';
import { clampWheelDay, wheelDays, wheelIndex, wheelYears } from '../src/logic/wheel.ts';

test('a month offers exactly the days it holds', () => {
  assert.equal(wheelDays(2026, 0).length, 31, 'January has 31');
  assert.equal(wheelDays(2026, 3).length, 30, 'April has 30');
  assert.equal(wheelDays(2025, 1).length, 28, 'February 2025 has 28');
  // A leap year must not be clamped to 28 — the bug that hides 29 February.
  assert.equal(wheelDays(2024, 1).length, 29, 'February 2024 has 29');
  // The century rule: 1900 is not a leap year, 2000 is.
  assert.equal(wheelDays(1900, 1).length, 28);
  assert.equal(wheelDays(2000, 1).length, 29);
});

test('the day column runs 1..n in order', () => {
  assert.deepEqual(wheelDays(2026, 3), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
});

test('a day too large for the month is pulled back to its last day', () => {
  // 31 January turned to February must land on a real day, not 31 February.
  assert.equal(clampWheelDay(2026, 1, 31), 28);
  assert.equal(clampWheelDay(2024, 1, 31), 29, 'a leap February keeps 29');
  // A day the month does hold is left alone.
  assert.equal(clampWheelDay(2026, 0, 31), 31);
  assert.equal(clampWheelDay(2026, 3, 30), 30);
  // Nonsense input still yields a day the month has.
  assert.equal(clampWheelDay(2026, 1, 0), 1);
  assert.equal(clampWheelDay(2026, 1, Number.NaN), 1);
});

test('the year column runs newest first down to the floor', () => {
  assert.deepEqual(wheelYears(2024, 2027), [2027, 2026, 2025, 2024]);
  // A single year is one row, not an empty list.
  assert.deepEqual(wheelYears(2026, 2026), [2026]);
  // A floor above the cap yields nothing rather than counting up forever.
  assert.deepEqual(wheelYears(2030, 2026), []);
});

test('a wheel rests on the chosen row, or the first when it is absent', () => {
  const list = wheelDays(2026, 1);
  assert.equal(wheelIndex(list, 1), 0);
  assert.equal(wheelIndex(list, 15), 14);
  // A stored 31 with the month now showing 28 falls back to the top rather than
  // returning -1, which would scroll the wheel past its own content.
  assert.equal(wheelIndex(list, 31), 0);
});
