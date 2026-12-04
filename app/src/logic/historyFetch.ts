/* Allfold — asking the feed for daily closes.

   Yahoo's chart endpoint answers a year of daily closes in one call per symbol.
   The browser cannot read it (no CORS header, and the app's worker only serves
   the one-day quote), but a device can: React Native's fetch has no origin
   policy. So this is best-effort by design — on the web build it fails, the
   caller keeps its reconstructed curve, and nothing on screen claims otherwise.

   One symbol at a time, capped, and a failure costs that symbol only: a ticker
   the feed does not know must not take the other twelve off the chart. */

import { parseChartHistory, type DailyClose } from './history.ts';
import { yahooSymbol, type QuoteTarget } from './yahooQuotes.ts';

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';

/** A year of daily closes: enough for every window the chart offers, and one
    request per holding however many windows the user tries. */
const RANGE = '1y';

/** The most symbols one refresh will ask about. A portfolio is a handful; this
    is the ceiling that stops a mistyped import fanning out. */
const MAX_SYMBOLS = 24;

/** Daily closes keyed by the app's own ticker (not the Yahoo one, which carries
    an exchange suffix). */
export async function fetchHistory(
  targets: QuoteTarget[],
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
  for (const t of wanted) {
    const ticker = yahooSymbol(t.symbol, t.exchange);
    if (!ticker) continue;
    try {
      const res = await fetchImpl(`${YAHOO}/${encodeURIComponent(ticker)}?interval=1d&range=${RANGE}`, {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const series = parseChartHistory(await res.json());
      if (series.length > 1) bySymbol[t.symbol] = series;
    } catch (e) {
      onSymbolFailure(t.symbol, e);
    }
  }
  return bySymbol;
}
