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
import { DEFAULT_MARKET_PROXY } from './quotes.ts';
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

/** The marker the proxy's history answer carries. A worker deployed before that
    path existed answers `/history` with *prices* — it only looks at `symbols` —
    so a caller trusting the status code would parse one day of quotes as a year
    of closes. Anything without this marker is treated as no answer at all, and
    the direct route below is used instead: an old worker is slow, never wrong. */
const HISTORY_SERVICE = 'allfold-yahoo-history';

/** One request for every symbol, through the project's proxy.

    The phone's own IP is rate-limited by Yahoo (429, seen in the wild and from
    every datacentre), and that is what left every chart drawing the curve
    rebuilt from trades — a straight line for a position bought once. The proxy
    the prices already use takes the same request and caches it. */
async function fetchHistoryViaProxy(
  wanted: QuoteTarget[],
  span: HistorySpan,
  fetchImpl: typeof fetch,
): Promise<Record<string, DailyClose[]> | null> {
  if (!DEFAULT_MARKET_PROXY) return null;
  const tickers = wanted.map((t) => ({
    app: t.symbol,
    yahoo: yahooSymbol(t.symbol, t.exchange, t.currency),
  }));
  const asked = tickers.map((t) => t.yahoo).filter((t): t is string => Boolean(t));
  if (asked.length === 0) return null;
  try {
    const res = await fetchImpl(
      `${DEFAULT_MARKET_PROXY}/history?symbols=${encodeURIComponent(asked.join(','))}` +
        `&interval=${encodeURIComponent(span.interval)}&range=${encodeURIComponent(span.range)}`,
      { headers: { accept: 'application/json' } },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      service?: string;
      results?: Record<string, unknown>;
    };
    if (body?.service !== HISTORY_SERVICE || !body.results) return null;
    const bySymbol: Record<string, DailyClose[]> = {};
    for (const t of tickers) {
      if (!t.yahoo) continue;
      const chart = body.results[t.yahoo];
      if (!chart) continue;
      const series = parseChartHistory(chart);
      if (series.length > 1) bySymbol[t.app] = series;
    }
    return bySymbol;
  } catch {
    return null;
  }
}

/** A five-year daily series: what a back-dated trade is priced from. Longer than
    the charts need because a trade can be years old, and daily because a trade
    fills at one price on one day. */
export const TRADE_SPAN: HistorySpan = { range: '5y', interval: '1d' };

/** The close at or before a day.

    A trade entered for an old date must be priced at what the market said *then*
    — today's quote is the one figure that is certainly wrong for it. A day the
    market was shut has no close of its own, so the previous session's is the
    answer: that is the price the order could actually have filled at. The
    comparison is on the day part, because a close carries a time
    (`2026-11-03T14:30`) and would otherwise sort after a bare date. */
export function closeOn(closes: readonly DailyClose[], date: string): number | undefined {
  const day = date.slice(0, 10);
  let best: DailyClose | undefined;
  for (const c of closes) {
    if (c.date.slice(0, 10) > day) continue;
    if (!best || c.date >= best.date) best = c;
  }
  return best && best.close > 0 ? best.close : undefined;
}

/** One instrument's close on (or before) a day, through the same history path the
    charts use — the proxy first, so it needs no key and works on the web build
    too. `undefined` when the feed cannot say, which leaves the user's own figure
    alone rather than substituting today's price for an old day's. */
export async function priceOnDay(
  target: QuoteTarget,
  date: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number | undefined> {
  const symbol = target.symbol.trim().toUpperCase();
  if (!symbol || !date) return undefined;
  const closes = (
    await fetchHistory([{ symbol, exchange: target.exchange, currency: target.currency }], TRADE_SPAN, fetchImpl)
  )[symbol];
  return closes ? closeOn(closes, date) : undefined;
}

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
    const key = `${symbol}:${(t.currency ?? '').toUpperCase()}`;
    if (!symbol || seen.has(key)) continue;
    seen.add(key);
    wanted.push({ symbol, exchange: t.exchange, currency: t.currency });
    if (wanted.length >= MAX_SYMBOLS) break;
  }

  // The proxy first, in one request for the whole portfolio; Yahoo directly
  // only when it cannot answer.
  const proxied = await fetchHistoryViaProxy(wanted, span, fetchImpl);
  if (proxied && Object.keys(proxied).length > 0) return proxied;

  const bySymbol: Record<string, DailyClose[]> = {};
  const queue = [...wanted];
  const worker = async () => {
    for (;;) {
      const t = queue.shift();
      if (!t) return;
      const ticker = yahooSymbol(t.symbol, t.exchange, t.currency);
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
