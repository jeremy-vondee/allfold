import type { Pause } from '../types.ts';
import { MONTHS } from './finance.ts';
import { daysBetween } from './term.ts';

/** One pause as the history shows it: the span, its length, and whether it is
    still open. `days` is the count the row prints, so the screen and any total
    over it cannot disagree about how long a budget sat paused. */
export interface PauseSpan {
  from: string;
  to?: string;
  days: number;
  open: boolean;
}

/** A date the way the history reads it: "2 Nov 2026".

    The app stores ISO dates because they sort and compare; a person reading a
    list of pauses needs the day first. Anything that is not a full ISO date is
    handed back untouched rather than turned into "NaN undefined". */
export function prettyDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Every pause a budget or a goal has had, newest first.

    A pause with no `to` is the one running now, and its length is measured to
    `today` — the figure a user reading the history wants ("paused 4 days so
    far"), not a blank. Sorted newest-first because the recent pause is the one
    being asked about; the array is copied first so the dataset is never sorted
    in place. */
export function pauseSpans(b: { pauses?: Pause[] }, today: string): PauseSpan[] {
  return [...(b.pauses ?? [])]
    .sort((x, y) => (x.from < y.from ? 1 : x.from > y.from ? -1 : 0))
    .map((p) => ({
      from: p.from,
      ...(p.to !== undefined ? { to: p.to } : {}),
      days: Math.max(0, daysBetween(p.from, p.to ?? today) ?? 0),
      open: p.to === undefined,
    }));
}
