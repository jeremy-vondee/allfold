import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clampDayToSpan,
  clampWheelDay,
  monthInSpan,
  wheelDateAllowed,
  wheelDays,
  wheelIndex,
  wheelSnapIndex,
  wheelWindow,
  wheelYearSpan,
  wheelYears,
} from '../src/logic/wheel.ts';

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

test('a wheel snaps to the nearest row, clamped to its ends', () => {
  assert.equal(wheelSnapIndex(0, 34, 31), 0, 'the top row');
  assert.equal(wheelSnapIndex(34 * 5, 34, 31), 5);
  assert.equal(wheelSnapIndex(34 * 30, 34, 31), 30, 'the last row');
  // Past an end the column rests on it rather than running off its content.
  assert.equal(wheelSnapIndex(-34, 34, 31), 0, 'above the first row clamps to it');
  assert.equal(wheelSnapIndex(34 * 99, 34, 31), 30, 'below the last row clamps to it');
});

test('a nudge shorter than half a row lands back on the row it started on', () => {
  // The rule that used to live in `settledWheelIndex` is the snap now: the wheel
  // rests on an exact row, so the only question is which one, and a glance at the
  // column can no longer write a neighbour the user never chose.
  assert.equal(wheelSnapIndex(34 * 5 + 12, 34, 31), 5, 'a third of a row off stays put');
  assert.equal(wheelSnapIndex(34 * 5 + 16, 34, 31), 5, 'just under half stays put');
  assert.equal(wheelSnapIndex(34 * 5 + 17, 34, 31), 6, 'just over half is a turn');
  assert.equal(wheelSnapIndex(34 * 5 + 34, 34, 31), 6, 'a whole row is a turn');
});

test('nonsense offsets rest on the first row rather than a wrong one', () => {
  assert.equal(wheelSnapIndex(Number.NaN, 34, 31), 0);
  assert.equal(wheelSnapIndex(100, 0, 31), 0, 'a zero row height has no rows');
  assert.equal(wheelSnapIndex(100, 34, 0), 0, 'an empty column has no rows');
});

test('a day outside the allowed span is refused, and the span is inclusive', () => {
  // The rollover's new-maturity picker bounds the term by the rollover day, so
  // the day before it must not be committable.
  assert.equal(wheelDateAllowed(2026, 10, 23, '2026-11-23'), true, 'the floor itself');
  assert.equal(wheelDateAllowed(2026, 10, 22, '2026-11-23'), false, 'a day before the floor');
  assert.equal(wheelDateAllowed(2026, 10, 24, '2026-11-23'), true, 'a day after the floor');
  // The ceiling is inclusive too.
  assert.equal(wheelDateAllowed(2026, 10, 30, undefined, '2026-11-30'), true, 'the ceiling itself');
  assert.equal(wheelDateAllowed(2026, 11, 1, undefined, '2026-11-30'), false, 'a day past the ceiling');
  // Both at once.
  assert.equal(wheelDateAllowed(2026, 10, 25, '2026-11-23', '2026-11-30'), true);
  assert.equal(wheelDateAllowed(2026, 10, 20, '2026-11-23', '2026-11-30'), false);
});

test('no bounds means every day is allowed', () => {
  assert.equal(wheelDateAllowed(2026, 0, 1), true);
  assert.equal(wheelDateAllowed(1999, 11, 31), true);
});

test('a malformed bound is ignored rather than blocking every day', () => {
  // A stray keypress must not empty the wheel; the day stays selectable.
  assert.equal(wheelDateAllowed(2026, 10, 23, 'not-a-date'), true);
  assert.equal(wheelDateAllowed(2026, 10, 23, '', ''), true);
  assert.equal(wheelDateAllowed(2026, 10, 23, undefined, '2026-1-3'), true, 'unpadded is not a date');
});

test('the span compares correctly across a year boundary', () => {
  // String comparison of ISO dates only works because the parts are zero-padded.
  assert.equal(wheelDateAllowed(2027, 0, 1, '2026-12-31'), true, 'New Year after the floor');
  assert.equal(wheelDateAllowed(2026, 11, 31, undefined, '2027-01-01'), true, 'New Year before the ceiling');
  assert.equal(wheelDateAllowed(2026, 11, 31, '2027-01-01'), false);
});

test('a minDate raises the floor, so no unusable years are offered', () => {
  // The day-it-happened picker is bounded by the term's maturity. Before the
  // floor was raised it offered every year back to 1970 — 56 years the day grid
  // would refuse — so scrolling to the only usable year was the whole job.
  const years = wheelYearSpan({ minDate: '2026-11-23', todayYear: 2026 });
  assert.equal(years[0], 2026, 'newest first');
  assert.equal(years[years.length - 1], 2026, 'and the floor is the maturity year');
  assert.ok(!years.includes(2025), 'a year the span refuses is not offered');
});

test('a floor and ceiling in the same year is one row, not an empty column', () => {
  // The legitimate one-row case: a field bounded within a single year. This is
  // what the previous rule mistook for a bug and over-corrected on, which
  // brought back the decades of dead years.
  const years = wheelYearSpan({ minDate: '2026-11-23', maxDate: '2026-11-30', todayYear: 2026 });
  assert.deepEqual(years, [2026]);
});

test('a future minDate raises the ceiling rather than emptying the column', () => {
  // A column whose ceiling sits below the floor would render no rows at all, so
  // the floor lifts the ceiling with it.
  const years = wheelYearSpan({ minDate: '2028-03-01', todayYear: 2026 });
  assert.equal(years[0], 2028, 'the column reaches the floor');
  assert.equal(years[years.length - 1], 2028, 'and starts there');
});

test('a future field spans its floor to its cap, not to today', () => {
  // The new-maturity picker: minDate is the day after the rollover, maxYear is
  // 30 years out. The column must reach the cap, or the far years are missing.
  const years = wheelYearSpan({ minDate: '2026-11-24', maxYear: 2056, todayYear: 2026 });
  assert.equal(years[0], 2056, 'the cap is the newest year');
  assert.equal(years[years.length - 1], 2026, 'the floor is the oldest');
  assert.ok(years.includes(2027), 'and next year is reachable');
});

test('an explicit maxYear raises the far end of the year column', () => {
  const years = wheelYearSpan({ maxYear: 2030, todayYear: 2026 });
  assert.equal(years[0], 2030, 'the cap is the newest year');
  assert.ok(years.includes(2026));
});

test('a maxDate caps the year column at that date, and no further', () => {
  const years = wheelYearSpan({ maxDate: '2024-06-30', todayYear: 2026 });
  assert.equal(years[0], 2024, 'a past-only picker cannot be walked into the future');
});

test('a selected year beyond the caps is still offered', () => {
  // Otherwise reopening the picker on a stored future date would move the year.
  const years = wheelYearSpan({ maxDate: '2024-06-30', selected: new Date(2027, 0, 1), todayYear: 2026 });
  assert.equal(years[0], 2027, 'the stored year leads');
});

test('a year column never runs backwards from its own floor', () => {
  const years = wheelYearSpan({ minYear: 2030, todayYear: 2026 });
  assert.equal(years[0], 2030, 'the floor is also the ceiling when nothing else is set');
  assert.deepEqual(years, [2030]);
});

test('a malformed maxDate is ignored rather than emptying the column', () => {
  const years = wheelYearSpan({ maxDate: 'not-a-date', todayYear: 2026 });
  assert.equal(years[0], 2026);
  assert.ok(years.length > 1);
});

/* The drum's look and motion. These are source checks because the shape is what
   regressed: three flat rows with no fade, no padding and no settling motion read
   as three cramped lists rather than a picker. */

const formsSource = readFileSync(new URL('../src/ui/forms.tsx', import.meta.url), 'utf8');

test('the drum shows five rows, and three when compact', () => {
  assert.match(formsSource, /const rows = compact \? 3 : 5;/, 'a full wheel is five rows');
  assert.match(formsSource, /height: rowH \* rows/, 'the wheel is as tall as its rows');
  assert.match(formsSource, /half \* rowH/, 'and the strip is offset by half its height so the ends reach the line');
});

test('rows fade from the centre line, and nothing else is animated per row', () => {
  assert.match(formsSource, /scroll\.interpolate\(/, 'the fade follows the wheel offset');
  assert.match(formsSource, /outputRange: \[0\.18, 1, 0\.18\]/, 'the neighbours are faint, the centre solid');
  // One animated property per row. A second interpolation per row — the old
  // 0.88 scale — doubled the nodes every frame of a drag had to update, and on
  // the JS driver that is what "the wheel is slow" was made of.
  assert.doesNotMatch(formsSource, /outputRange: \[0\.88, 1, 0\.88\]/, 'no per-row scale to pay for');
});

test('the wheel owns its gesture, because a nested scroller could not be turned', () => {
  // The regression this pins: as a `ScrollView` inside the sheet's body it was
  // handed to the sheet's responder, and no column turned on a phone at all. A
  // `PanResponder` and then pointer events both failed the same way on a device.
  // It is a gesture-handler pan now: the native gesture system drives it, so
  // neither the row's `Pressable` nor the sheet's scrolling can take the drag.
  const wheel = formsSource.slice(
    formsSource.indexOf('function Wheel<'),
    formsSource.indexOf('/** Pick an icon.'),
  );
  assert.match(wheel, /Gesture\.Pan\(\)/, 'the drum reads a pan');
  assert.match(wheel, /GestureDetector/, 'and is mounted in a detector');
  assert.doesNotMatch(wheel, /onPointerDown/, 'pointer events never fired on the device');
  assert.doesNotMatch(wheel, /<ScrollView/, 'it is not a scroller any more');
});

test('the picker panel has air around the wheels', () => {
  assert.match(formsSource, /padding: 16,\n    gap: 16,/, 'the panel pads its wheels');
  assert.match(formsSource, /wheelRow: \{[^}]*gap: 16/, 'the columns are apart, on the 8pt grid');
});

test('a drum builds only the rows near the band', () => {
  // A date picker is three wheels of three copies: 31+12+57 = 100 rows each, 300
  // in all, every one an Animated.View the JS driver restyles on each frame.
  // The window is what keeps that off the phone's main thread.
  assert.deepEqual(wheelWindow(50, 300, 2, 3), { first: 45, last: 55 });
});

test('the window always holds the row under the band, at either end', () => {
  for (const centre of [0, 1, 2, 3, 7, 8, 9, 10]) {
    const { first, last } = wheelWindow(centre, 11, 2, 3);
    assert.ok(first <= centre && centre <= last, `centre ${centre} is inside ${first}..${last}`);
    // And the whole visible drum, not just its centre row.
    assert.ok(first <= Math.max(0, centre - 2), `row ${centre - 2} is mounted`);
    assert.ok(last >= Math.min(10, centre + 2), `row ${centre + 2} is mounted`);
  }
  assert.deepEqual(wheelWindow(0, 11, 2, 3), { first: 0, last: 5 });
  assert.deepEqual(wheelWindow(10, 11, 2, 3), { first: 5, last: 10 });
});

test('a column shorter than the window is built whole', () => {
  // A year column bounded to three years is three rows, not a window of nine.
  assert.deepEqual(wheelWindow(1, 3, 1, 3), { first: 0, last: 2 });
  // A centre outside the column is clamped rather than trusted.
  assert.deepEqual(wheelWindow(-4, 3, 1, 3), { first: 0, last: 2 });
  assert.deepEqual(wheelWindow(99, 3, 1, 3), { first: 0, last: 2 });
});

test('a wheel turn keeps its window under the drum as it travels', () => {
  // Sweep the whole column the way a drag does, one row at a time, and check the
  // window never loses the row it is resting on.
  let win = wheelWindow(57, 171, 2, 3);
  for (let centre = 57; centre < 120; centre++) {
    if (centre < win.first + 2 || centre > win.last - 2) win = wheelWindow(centre, 171, 2, 3);
    assert.ok(win.first <= centre && centre <= win.last, `centre ${centre} fell outside ${win.first}..${win.last}`);
  }
});

test('turning the month lands on a day inside the span, not on a refusal', () => {
  // The rollover day on a maturity card: the term matured 30 October and today
  // is 29 November, so the span is one month wide. Turning the month column from
  // October to November used to keep day 30, which is outside the span, so the
  // turn committed nothing — and no gesture could reach the 29th.
  assert.equal(clampDayToSpan(2026, 10, 30, '2026-10-30', '2026-11-29'), 29);
  // A month wholly inside the span is left alone.
  assert.equal(clampDayToSpan(2026, 9, 15, '2026-01-01', '2026-12-31'), 15);
  // A day before the floor is pulled up to the floor.
  assert.equal(clampDayToSpan(2026, 9, 15, '2026-10-30', '2026-11-29'), 30);
  // A month wholly outside the span has no day to land on: the day is only
  // clamped to the month's length, and `wheelDateAllowed` still refuses it.
  assert.equal(clampDayToSpan(2026, 11, 31, '2026-10-30', '2026-11-29'), 31);
  assert.equal(wheelDateAllowed(2026, 11, 31, '2026-10-30', '2026-11-29'), false);
  // The short-month rule still holds: 31 January turned to February is the 28th.
  assert.equal(clampDayToSpan(2026, 1, 31), 28);
});

test('a month with no allowed day is not offered', () => {
  assert.equal(monthInSpan(2026, 9, '2026-10-30', '2026-11-29'), true);
  assert.equal(monthInSpan(2026, 10, '2026-10-30', '2026-11-29'), true);
  assert.equal(monthInSpan(2026, 8, '2026-10-30', '2026-11-29'), false);
  assert.equal(monthInSpan(2026, 11, '2026-10-30', '2026-11-29'), false);
  // No span at all leaves every month choosable.
  assert.equal(monthInSpan(2026, 0), true);
});
