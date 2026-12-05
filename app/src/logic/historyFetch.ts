/* Allfold — asking the feed for daily closes.

   Yahoo's chart endpoint answers a year of daily closes in one call per symbol.
   The browser cannot read it (no CORS header, and the app's worker only serves
   the one-day quote), but a device can: React Native's fetch has no origin
   policy. So this is best-effort by design — on the web build it fails, the
   caller keeps its reconstructed curve, and nothing on screen claims otherwise.

   A few at a time, capped, and a failure costs that symbol only: a ticker the
   feed does not know must not take the other twelve off the chart. The requests
   run in a small pool rather than one after another, because a window switch
   waits on all of them: thirteen sequential calls is several seconds of a chart
   that has not changed yet. */

import { parseChartHistory, type DailyClose } from './history.ts';
import { yahooSymbol, type QuoteTarget } from './yahooQuotes.ts';

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';

/** What one request asks for. Daily closes cover every window but the shortest:
    a day has two prints in a daily series, so 1D is asked for separately, at
    five-minute granularity, and 1W reads comfortably from the daily series. */
export interface HistorySpan {
  range: string;
  interval: string;
}

/** A year of daily closes: the short windows, and YTD and 1Y, one request per
    holding however many of them the user tries. */
export const DAILY_SPAN: HistorySpan = { range: '1y', interval: '1d' };
/** All of it, weekly. The daily series stops at a year, so a MAX window drawn
    from it is the same picture as 1Y — two chips that look broken because they
    draw the same line. Weekly bars reach back decades in a few hundred points,
    which is all a phone-width chart can show anyway. */
export const ALL_SPAN: HistorySpan = { range: 'max', interval: '1wk' };
/** Today, minute by minute, for the 1D window. Short-lived, so it is cached for
    minutes rather than hours. */
export const INTRADAY_SPAN: HistorySpan = { range: '1d', interval: '5m' };
/** The last five sessions at half-hour granularity, for the 1W window. A daily
    series holds five prints for a week, which reads as five joined dots; this
    reads as a week of trading. */
export const WEEK_SPAN: HistorySpan = { range: '5d', interval: '30m' };
/** A month at hourly granularity, for the 1M window — twenty-one daily dots is a
    shape, but an hour is a month of trading. */
export const MONTH_SPAN: HistorySpan = { range: '1mo', interval: '1h' };
/** Three months at hourly granularity, for the 3M window. */
export const QUARTER_SPAN: HistorySpan = { range: '3mo', interval: '1h' };

/** The most symbols one refresh will ask about. A portfolio is a handful; this
    is the ceiling that stops a mistyped import fanning out. */
const MAX_SYMBOLS = 24;
/** How many requests are in flight at once. Polite to the feed, and still fast
    enough that a window's bars land in about the time one request takes. */
const CONCURRENCY = 5;

/** Daily closes keyed by the app's own ticker (not the Yahoo one, which carries
    an exchange suffix). */
export async function fetchHistory(
  targets: QuoteTarget[],
  span: HistorySpan = DAILY_SPAN,
  fetchImpl: typeof fetch = fetch,
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
): Promise<Record<string, DailyClose[]>> {
  const seen = new Set<string>();
  const wanted: QuoteTarget[] = [];
  for (const t of targets) {
    const symbol = t.symbol.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    wanted.push({ symbol, exchange: t.exchange });
    if (wanted.length >= MAX_SYMBOLS) break;
  }

  const bySymbol: Record<string, DailyClose[]> = {};
  const queue = [...wanted];
  const worker = async () => {
    for (;;) {
      const t = queue.shift();
      if (!t) return;
      const ticker = yahooSymbol(t.symbol, t.exchange);
      if (!ticker) continue;
      try {
        const res = await fetchImpl(
          `${YAHOO}/${encodeURIComponent(ticker)}?interval=${span.interval}&range=${span.range}`,
          { headers: { accept: 'application/json' } },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const series = parseChartHistory(await res.json());
        if (series.length > 1) bySymbol[t.symbol] = series;
      } catch (e) {
        onSymbolFailure(t.symbol, e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return bySymbol;
}
