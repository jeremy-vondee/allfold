/* Allfold — the arithmetic behind a scroll-wheel date picker.

   A wheel shows three columns — day, month, year — and the chosen date is
   whatever sits under the centre line. Two things have to be worked out that a
   plain list of numbers cannot do on its own, and both are easy to get wrong in
   a way that only shows up on the last day of a month:

   - **the days a month actually has.** Clamping to 28 hides 29 February in a
     leap year; offering 31 in April lets the user pick a day that does not
     exist. `wheelDays` reads the real length, so the column always offers
     exactly the days the month holds.
   - **what happens when the month shortens under the chosen day.** A date set to
     31 January, then the month wheel turned to February, must land on a real
     day. `clampWheelDay` pulls it back to the month's last day rather than
     leaving the wheel on a day that is not there, which would otherwise commit
     an invalid ISO date.

   Kept out of the component so it can be tested without a renderer. */

import { daysInMonth } from './finance.ts';

/** Every day number the month holds, 1..n — the day column's contents. */
export function wheelDays(year: number, monthIndex: number): number[] {
  const n = daysInMonth(year, monthIndex);
  return Array.from({ length: n }, (_, i) => i + 1);
}

/** `day` pulled back to the last day `year`/`monthIndex` actually has. Used when
    the month or year wheel moves under a day the new month is too short for. */
export function clampWheelDay(year: number, monthIndex: number, day: number): number {
  const n = daysInMonth(year, monthIndex);
  if (!Number.isFinite(day) || day < 1) return 1;
  return day > n ? n : Math.floor(day);
}

/** The years the year column offers, newest first from `max` down to `min`.
    Newest-first is what the old drill-down did and what a saver expects when
    picking a past date; a maturity is reached by scrolling up. */
export function wheelYears(min: number, max: number): number[] {
  const out: number[] = [];
  for (let y = max; y >= min; y--) out.push(y);
  return out;
}

/** Whether `year`/`monthIndex`/`day` falls inside an allowed span. A date
    picker's `minDate` and `maxDate` bound which days may be chosen; the wheel
    still shows the neighbours so the column has context, but a day outside the
    span is drawn dim and cannot be committed.

    Both bounds are inclusive, and either may be absent. A bound that is not a
    real `YYYY-MM-DD` is ignored rather than silently blocking everything —
    a malformed cap should cost the user nothing. */
export function wheelDateAllowed(
  year: number,
  monthIndex: number,
  day: number,
  minDate?: string,
  maxDate?: string,
): boolean {
  const iso = `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) && iso < minDate) return false;
  if (maxDate && /^\d{4}-\d{2}-\d{2}$/.test(maxDate) && iso > maxDate) return false;
  return true;
}

/** `day` pulled back into the allowed span, inside the month being shown.

    A date picker bounded to a month — the rollover day on a maturity card is
    bounded by the term's maturity at one end and today at the other — can be
    turned from 30 October to November with a 29 November cap. Refusing that
    turn, which is what the screen did, leaves the wheel visibly moving while the
    field does not change, and no gesture gets the user to the 29th: the month
    column is the only way there. So the day is clamped into the span instead,
    exactly as `clampWheelDay` clamps it into the month.

    A month that lies entirely outside the span has no day to land on; the day is
    then only clamped to the month's length, and the caller's `wheelDateAllowed`
    check still refuses it. */
export function clampDayToSpan(
  year: number,
  monthIndex: number,
  day: number,
  minDate?: string,
  maxDate?: string,
): number {
  const d = clampWheelDay(year, monthIndex, day);
  const iso = (n: number) =>
    `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
  const valid = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const first = iso(1);
  const last = iso(daysInMonth(year, monthIndex));
  if (valid(minDate) && last < minDate!) return d;
  if (valid(maxDate) && first > maxDate!) return d;
  let out = d;
  if (valid(minDate) && iso(out) < minDate!) out = Number(minDate!.slice(8, 10));
  if (valid(maxDate) && iso(out) > maxDate!) out = Number(maxDate!.slice(8, 10));
  return out;
}

/** Whether a month holds at least one day inside the span. The month column is
    bounded the same way the day column is — a month with no allowed day is drawn
    dim and cannot be chosen — so a picker bounded to a single month does not
    offer eleven dead ones that turn and then do nothing. */
export function monthInSpan(
  year: number,
  monthIndex: number,
  minDate?: string,
  maxDate?: string,
): boolean {
  const pad = (n: number) => String(n).padStart(2, '0');
  const first = `${year}-${pad(monthIndex + 1)}-01`;
  const last = `${year}-${pad(monthIndex + 1)}-${pad(daysInMonth(year, monthIndex))}`;
  const valid = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (valid(minDate) && last < minDate!) return false;
  if (valid(maxDate) && first > maxDate!) return false;
  return true;
}

/** Which rows of a column are worth building.

    A drum mounts only the rows near the band: the three-copy column a date
    picker uses is 300 rows across the three wheels, and every one of them
    carries an `Animated.View` whose style the JS driver updates on each frame of
    a drag. That is free on a desktop browser and is what a wheel that "feels
    slow" is on a phone. The rows outside the window are clipped by the drum, so
    not building them costs nothing visible.

    `first`/`last` are inclusive indices into the *whole* column (all copies), and
    the window always contains `centre`, so the row under the band is never the
    one missing. A spacer of `first` rows stands in for what is skipped, so row
    `i` still sits at `i * rowH` and every fade and scale keeps its own index. */
export function wheelWindow(
  centre: number,
  count: number,
  half: number,
  pad: number,
): { first: number; last: number } {
  if (!(count > 0)) return { first: 0, last: 0 };
  const c = Math.min(count - 1, Math.max(0, Math.round(centre)));
  return {
    first: Math.max(0, c - half - pad),
    last: Math.min(count - 1, c + half + pad),
  };
}

/** The years a date picker's year column offers, newest first.

    Three inputs, and the difference between them is the whole point:

    - `minYear`/`maxYear` are the caller's explicit span (a maturity date asks
      for a later cap than today).
    - `maxDate` caps the *far* end, so a past-only field cannot be walked into
      the future and then found holding a day the save refuses.
    - `minDate` raises the *near* end, so a field bounded below does not offer
      decades of years the day grid will refuse. The day-it-happened picker is
      bounded by the term's maturity, and offering 1970 was 56 unusable years.

    The floor can never sit above the ceiling: when it would, the floor lifts
    the ceiling with it, or the column would render no rows at all. That is the
    case the old rule over-corrected — it stopped `minDate` raising the floor
    entirely, which brought the decades of dead years back.

    A `selected` date outside the caps is still included, or reopening the picker
    on it would silently move the year. */
export function wheelYearSpan({
  minYear,
  maxYear,
  maxDate,
  minDate,
  selected,
  todayYear,
}: {
  minYear?: number;
  maxYear?: number;
  maxDate?: string;
  minDate?: string;
  selected?: Date | null;
  todayYear: number;
}): number[] {
  const maxDateYear = maxDate && /^\d{4}-\d{2}-\d{2}$/.test(maxDate) ? Number(maxDate.slice(0, 4)) : undefined;
  const minDateYear = minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? Number(minDate.slice(0, 4)) : undefined;
  const first = Math.max(minYear ?? 1970, minDateYear ?? 0);
  const last = Math.max(
    maxDateYear ?? maxYear ?? todayYear,
    selected ? selected.getFullYear() : 0,
    first,
  );
  return wheelYears(first, last);
}

/** The index of `value` in `list`, or 0 when it is absent — the row a wheel
    should rest on when it opens. Absent is a real case: a stored day of 31 and a
    month now showing 30, or a year outside the offered range. */
export function wheelIndex(list: readonly number[], value: number): number {
  const i = list.indexOf(value);
  return i < 0 ? 0 : i;
}

/** The row a wheel rests on for an offset, clamped to the column's ends.

    The wheel snaps itself to this on release, so the offset it reports is always
    an exact multiple of the row height. The old rule here refused a rest that was
    not within a quarter row of a boundary — it existed because the wheel used to
    be a `ScrollView` and could come to rest a few pixels off a row, which on the
    web committed a neighbour nobody picked. The snap is that rule now: a nudge
    shorter than half a row lands back on the row it started on and commits
    nothing, and a longer one is a deliberate turn. */
export function wheelSnapIndex(offset: number, row: number, count: number): number {
  if (!Number.isFinite(offset) || !(row > 0) || !(count > 0)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offset / row)));
}
