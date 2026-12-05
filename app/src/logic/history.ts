/* Allfold — the portfolio's real price history.

   `performanceSeries` rebuilds a curve from what the app recorded: each trade's
   price at its date, held flat until the next one. That is honest, and it is a
   staircase — a line that only moves on the days a trade happened. The feed has
   the real thing: Yahoo's chart endpoint answers a daily close for every day the
   exchange traded, so the curve can move the way the market did.

   Two rules, both of them ways the chart lies otherwise:

   - A holding with no series is **flat at its own price**, not zero and not
     dropped. A hand-entered fund has no market to quote it, so its contribution
     is what the user typed, held still, while the quoted holdings move around it.
   - A series that starts after the window's first day is **back-filled from its
     first close**, so a holding bought two months ago does not read as a cliff
     to zero on the left of the chart.

   Pure and clock-free: the fetch lives in `historyFetch.ts`, the dates are the
   series' own, and the caller says what today is. */

import { conv } from './money.ts';
import type { CurrencyCode } from '../types.ts';
import type { Rates } from './rates.ts';

/** One print, in the instrument's own currency. */
export interface DailyClose {
  /** ISO `YYYY-MM-DDTHH:MM`, UTC. The time is kept because the 1D window asks
      for five-minute bars, and a date alone would collapse a whole day into one
      point — the day would draw as a single dot. */
  date: string;
  close: number;
}

/** One day of the portfolio, in the display currency. */
export interface HistoryPoint {
  date: string;
  value: number;
  /** Cash invested as at this date, in the display currency. `value - cost` is
      the gain, and a window's return is measured against `cost`, so a deposit
      does not read as profit. */
  cost: number;
}

/** The holding fields the series needs — not the whole `Holding`, so a test can
    build one without an account, a kind or a pie weight. */
export interface HistoryHolding {
  symbol: string;
  qty: number;
  price: number;
  currency: CurrencyCode;
  /** Units held on each date the position changed, oldest first. Absent for a
      holding the app has no trades for — it is then drawn at its full size
      throughout, which is the only thing that can be said about it. */
  units?: { date: string; qty: number; paid?: number }[];
}

/** Units held on `date`: the last recorded quantity at or before it, or none at
    all before the first — a position bought last week must not be drawn at full
    size across the year before it existed. */
function unitsOn(holding: HistoryHolding, date: string): number {
  const steps = holding.units;
  if (!steps || steps.length === 0) return holding.qty;
  let held = 0;
  for (const step of steps) {
    if (step.date <= date) held = step.qty;
    else break;
  }
  return held;
}

/** Cash invested in the holding as at `date`, in the instrument's own currency.

    A position's value moves for two reasons — the market and money paid in — and
    only the first is a gain. Carrying the running total alongside each point is
    what lets the card report a window's *return* rather than the change in the
    account, which counts every deposit as profit. */
function paidOn(holding: HistoryHolding, date: string): number {
  const steps = holding.units;
  if (!steps || steps.length === 0) return holding.qty * holding.price;
  let paid = 0;
  for (const step of steps) {
    if (step.date <= date) paid = step.paid ?? paid;
    else break;
  }
  return paid;
}

/** Read Yahoo's chart body into dated closes, in the instrument's major unit.

    Yahoo writes a minor unit with a lowercase final letter (`GBp` = pence), so
    the divisor comes from the same rule the quote parser uses — 108.45 pence is
    £1.0845, and treating it as pounds makes a holding a hundred times too big.
    Nulls are skipped rather than read as zero: a day the exchange did not print
    a close is a gap, not a crash. */
export function parseChartHistory(json: unknown): DailyClose[] {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        meta?: { currency?: string };
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }
    | undefined;
  const stamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const code = (result?.meta?.currency ?? '').trim();
  const last = code[code.length - 1];
  const minor = Boolean(last) && last === last.toLowerCase() && last !== last.toUpperCase();
  const divisor = code === 'GBX' || code === 'ILA' || code === 'ZAc' || code === 'ZAC' || minor ? 100 : 1;

  const out: DailyClose[] = [];
  for (let i = 0; i < stamps.length; i += 1) {
    const close = closes[i];
    if (typeof close !== 'number' || !Number.isFinite(close)) continue;
    const date = new Date(stamps[i] * 1000).toISOString().slice(0, 16);
    out.push({ date, close: close / divisor });
  }
  // Sorted and de-duplicated by print: the last of two bars sharing a timestamp
  // wins, which is the close.
  out.sort((a, b) => a.date.localeCompare(b.date));
  const deduped: DailyClose[] = [];
  for (const p of out) {
    if (deduped.length && deduped[deduped.length - 1].date === p.date) deduped[deduped.length - 1] = p;
    else deduped.push(p);
  }
  return deduped;
}

/** The portfolio's value on each date the feed covers, in the display currency.

    Every counted holding contributes on every date: a quoted one at that day's
    close, an unquoted one at its stored price. So the chart's shape is the
    market's, and a hand-entered fund is a flat band underneath it. */
export function historyValueSeries(
  holdings: HistoryHolding[],
  closes: Record<string, DailyClose[]>,
  display: CurrencyCode,
  rates: Rates,
  today: string,
): HistoryPoint[] {
  const dates = new Set<string>();
  for (const h of holdings) for (const p of closes[h.symbol] ?? []) dates.add(p.date);
  if (dates.size === 0) return [];
  // End of day, so today's bars sort before it and the final point is the
  // carried-forward value rather than something in the middle of the day.
  dates.add(`${today}T23:59`);

  const ordered = [...dates].sort();
  /* A cursor per holding, advanced as the dates move forward. Scanning each
     series from its start for every date is O(dates x holdings x series), which
     on a quarter of hourly bars is millions of string comparisons per render —
     enough to stall the screen on a phone. The dates are sorted, so one pass is
     exact. */
  const cursor = holdings.map(() => 0);
  const out: HistoryPoint[] = [];
  for (const date of ordered) {
    let value = 0;
    let cost = 0;
    for (let k = 0; k < holdings.length; k++) {
      const h = holdings[k];
      const held = unitsOn(h, date);
      if (!Number.isFinite(held) || held === 0) continue;
      cost += conv(paidOn(h, date), h.currency, display, rates.gbpPerUnit);
      const series = closes[h.symbol];
      let price = h.price;
      if (series && series.length > 0) {
        while (cursor[k] < series.length && series[cursor[k]].date <= date) cursor[k] += 1;
        // Before the first print, back-fill from it rather than reading zero.
        price = series[Math.max(0, cursor[k] - 1)].close;
      }
      value += conv(held * price, h.currency, display, rates.gbpPerUnit);
    }
    out.push({ date, value, cost });
  }
  return out;
}

/** At most `max` points, evenly spaced, first and last kept exactly.

    A quarter of hourly bars is around four hundred and fifty points: more than a
    phone-width chart can show, and every one of them is a path segment rebuilt
    on each render. Sampling keeps the shape and the endpoints — the last point
    is the figure the card states, so it must not be a near neighbour of it. */
export function samplePoints<T>(points: T[], max: number): T[] {
  if (points.length <= max || max < 2) return points;
  const step = (points.length - 1) / (max - 1);
  const out: T[] = [];
  for (let i = 0; i < max; i += 1) out.push(points[Math.round(i * step)]);
  return out;
}

/** One holding's value on each date the feed covers, in the display currency.

    The holding page draws this, so a position and the portfolio above it are the
    same arithmetic: the hero passes every counted holding to
    `historyValueSeries`, this passes one. Empty when the feed gave no closes —
    the caller then falls back to the curve rebuilt from trades, which is all the
    web build can draw. */
export function holdingCurve(
  holding: HistoryHolding,
  closes: Record<string, DailyClose[]> | null,
  display: CurrencyCode,
  rates: Rates,
  today: string,
): number[] {
  if (!closes) return [];
  return historyValueSeries([holding], closes, display, rates, today).map((pt) => pt.value);
}
